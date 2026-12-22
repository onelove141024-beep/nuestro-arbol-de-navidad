const SUPABASE_URL = "https://cbfbbcpwmwdyzdswrwku.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_tTzYK24V0ZpipbmXVkMnJw_OQw-Ght1";

const DEFAULT_TREE_ID = "115823cb-f55d-4a72-a8fc-cf12869977ba";
const CHRISTMAS_UNLOCK = new Date("2026-12-25T00:00:00-05:00");

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const $ = selector => document.querySelector(selector);

const accountForm = $("#account-form");
const giftForm = $("#gift-form");
const settingsForm = $("#tree-settings-form");

const accountStatus = $("#account-status");
const settingsStatus = $("#settings-status");
const giftStatus = $("#form-status");

let currentUser = null;
let currentTree = null;
let giftsChannel = null;

function message(element, text) {
  if (element) element.textContent = text;
}

function locked() {
  return new Date() < CHRISTMAS_UNLOCK;
}

function makeSlug(name, userId) {
  const clean = (name || "mi-arbol")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 35);

  return `${clean || "mi-arbol"}-${userId.slice(0, 8)}`;
}

async function ensureOwnerTree(user) {
  const { data: existing, error: searchError } = await db
    .from("trees")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (searchError) throw searchError;

  if (existing) return existing;

  const name =
    user.user_metadata?.display_name ||
    user.email?.split("@")[0] ||
    "Mi árbol";

  const newTree = {
    owner_id: user.id,
    year: 2026,
    slug: makeSlug(name, user.id),
    title: `Árbol de ${name} 2026`,
    owner_name: name,
    recipient_name: "",
    yape_number: "",
    plin_number: "",
    theme: {},
    is_public: true
  };

  const { data, error } = await db
    .from("trees")
    .insert(newTree)
    .select()
    .single();

  if (error) throw error;

  return data;
}

async function loadCurrentTree() {
  let tree = null;

  const requestedSlug =
    new URLSearchParams(window.location.search).get("tree");

  if (requestedSlug) {
    const { data, error } = await db
      .from("trees")
      .select("*")
      .eq("slug", requestedSlug)
      .maybeSingle();

    if (error) throw error;
    tree = data;

  } else if (currentUser) {
    tree = await ensureOwnerTree(currentUser);

  } else {
    const { data, error } = await db
      .from("trees")
      .select("*")
      .eq("id", DEFAULT_TREE_ID)
      .maybeSingle();

    if (error) throw error;
    tree = data;
  }

  if (!tree) {
    throw new Error(
      "No encontramos este árbol. Comprueba el enlace."
    );
  }

  currentTree = tree;
  showTree(tree);
}

function showTree(tree) {
  const isOwner =
    currentUser && currentUser.id === tree.owner_id;

  $("#tree-heading").textContent =
    `Regalitos bajo ${tree.title}`;

  $("#tree-description").textContent =
    tree.recipient_name
      ? `Con cariño para ${tree.recipient_name}.`
      : "Cada regalo confirmado aparecerá aquí.";

  $("#account-form").hidden = !!currentUser;
  $("#logout-button").hidden = !currentUser;
  $("#owner-panel").hidden = !isOwner;

  if (isOwner) {
    settingsForm.elements.title.value = tree.title || "";
    settingsForm.elements.owner_name.value = tree.owner_name || "";
    settingsForm.elements.recipient_name.value =
      tree.recipient_name || "";
    settingsForm.elements.yape_number.value =
      tree.yape_number || "";
    settingsForm.elements.plin_number.value =
      tree.plin_number || "";

    const link = new URL(window.location.href);
    link.searchParams.set("tree", tree.slug);
    $("#tree-link").value = link.toString();

    if (!new URLSearchParams(window.location.search).has("tree")) {
      window.history.replaceState({}, "", link.toString());
    }
  }

  const paymentParts = [];

  if (tree.yape_number) {
    paymentParts.push(`Yape: ${tree.yape_number}`);
  }

  if (tree.plin_number) {
    paymentParts.push(`Plin: ${tree.plin_number}`);
  }

  $("#payment-info").textContent =
    paymentParts.length
      ? paymentParts.join(" · ")
      : "El propietario todavía no ha agregado sus datos de pago.";

  const qr = $("#payment-qr");
  if (qr) {
    qr.hidden = tree.id !== DEFAULT_TREE_ID;
  }

  $("#gift-panel").hidden = false;

  loadGifts();
  subscribeToGifts();
}

function renderGift(gift) {
  const article = document.createElement("article");
  article.className = "gift";

  const icon = document.createElement("div");
  icon.className = "box-icon";
  icon.textContent = "🎁";

  const sender = document.createElement("strong");
  sender.textContent = gift.sender || "Regalo especial";

  const kind = document.createElement("span");
  kind.textContent = locked()
    ? "Cerradito hasta Navidad"
    : gift.kind || "Sorpresa";

  article.append(icon, sender, kind);

  if (!locked() && gift.message) {
    const dedication = document.createElement("p");
    dedication.textContent = gift.message;
    article.append(dedication);
  }

  return article;
}

async function loadGifts() {
  if (!currentTree) return;

  const grid = $("#gift-grid");
  grid.textContent = "Cargando regalitos…";

  const { data, error } = await db
    .from("gifts")
    .select("id,sender,kind,message,created_at")
    .eq("tree_id", currentTree.id)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Error cargando regalos:", error);
    grid.textContent = "No pudimos cargar los regalitos.";
    return;
  }

  grid.replaceChildren();

  if (!data || data.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Aún no hay regalitos. ¡Sé el primero!";
    grid.append(empty);
    return;
  }

  data.forEach(gift => {
    grid.append(renderGift(gift));
  });
}

function subscribeToGifts() {
  if (giftsChannel) {
    db.removeChannel(giftsChannel);
  }

  giftsChannel = db
    .channel(`gift-updates-${currentTree.id}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "gifts",
        filter: `tree_id=eq.${currentTree.id}`
      },
      () => loadGifts()
    )
    .subscribe();
}

accountForm.addEventListener("submit", async event => {
  event.preventDefault();

  const mode = event.submitter?.dataset.mode;
  const form = new FormData(accountForm);

  const email = form.get("email").trim();
  const password = form.get("password");
  const displayName = form.get("display_name").trim();

  const buttons = accountForm.querySelectorAll("button");
  buttons.forEach(button => button.disabled = true);

  message(accountStatus, "Conectando…");

  try {
    if (mode === "signup") {
      const { data, error } = await db.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: displayName }
        }
      });

      if (error) throw error;

      if (!data.session) {
        message(
          accountStatus,
          "Cuenta creada. Revisa tu correo para confirmar el registro. Después inicia sesión."
        );
        return;
      }

      message(accountStatus, "¡Cuenta creada!");

    } else {
      const { error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;
    }

  } catch (error) {
    message(accountStatus, "Error: " + error.message);

  } finally {
    buttons.forEach(button => button.disabled = false);
  }
});

settingsForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser || !currentTree) return;

  const form = new FormData(settingsForm);

  const changes = {
    title: form.get("title").trim(),
    owner_name: form.get("owner_name").trim(),
    recipient_name: form.get("recipient_name").trim(),
    yape_number: form.get("yape_number").trim(),
    plin_number: form.get("plin_number").trim()
  };

  message(settingsStatus, "Guardando…");

  const { data, error } = await db
    .from("trees")
    .update(changes)
    .eq("id", currentTree.id)
    .select()
    .single();

  if (error) {
    message(settingsStatus, "No se pudo guardar: " + error.message);
    return;
  }

  currentTree = data;
  showTree(data);

  message(settingsStatus, "¡Tu árbol se actualizó correctamente! 💚");
});

giftForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentTree) {
    message(giftStatus, "No hay un árbol seleccionado.");
    return;
  }

  const form = new FormData(giftForm);

  const entry = {
    tree_id: currentTree.id,
    sender: form.get("sender").trim(),
    recipient: form.get("recipient").trim() || null,
    kind: form.get("kind"),
    message: form.get("message").trim(),
    amount: Number(form.get("amount") || 0)
  };

  message(giftStatus, "Guardando tu regalo…");

  const { error } = await db
    .from("gifts")
    .insert(entry);

  if (error) {
    message(giftStatus, "No se pudo guardar: " + error.message);
    return;
  }

  message(
    giftStatus,
    "¡Tu regalo ya está bajo el árbol! Gracias por tu cariño 💚"
  );

  giftForm.reset();
  await loadGifts();
});

$("#logout-button").addEventListener("click", async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    message(accountStatus, "No se pudo cerrar sesión: " + error.message);
  }
});

$("#copy-tree-link").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#tree-link").value);
    message(settingsStatus, "¡Enlace copiado! 💚");

  } catch {
    message(settingsStatus, "Selecciona y copia el enlace manualmente.");
    $("#tree-link").select();
  }
});

function tick() {
  const element = $("#countdown");

  if (!element) return;

  if (locked()) {
    const days = Math.ceil(
      (CHRISTMAS_UNLOCK - new Date()) / 86400000
    );

    element.textContent =
      `🎄 Los regalos se abrirán el 25 de diciembre. Faltan ${days} días.`;

  } else {
    element.textContent =
      "✨ ¡Llegó Navidad! Ya pueden abrir sus regalitos.";
  }
}

async function startApp() {
  try {
    const { data, error } = await db.auth.getSession();

    if (error) throw error;

    currentUser = data.session?.user || null;

    await loadCurrentTree();
    tick();

  } catch (error) {
    console.error("Error iniciando la aplicación:", error);

    message(
      $("#gift-grid"),
      "No pudimos cargar el árbol: " + error.message
    );
  }
}

db.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
    setTimeout(async () => {
      try {
        currentUser = session?.user || null;
        await loadCurrentTree();

      } catch (error) {
        console.error(error);
        message(accountStatus, error.message);
      }
    }, 0);
  }
});

startApp();
