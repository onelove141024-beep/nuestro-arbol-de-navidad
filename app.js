const SUPABASE_URL = "https://cbfbbcpwmwdyzdswrwku.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_tTzYK24V0ZpipbmXVkMnJw_OQw-Ght1";

const CHRISTMAS_UNLOCK = new Date("2026-12-25T00:00:00-05:00");

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const $ = selector => document.querySelector(selector);

const accountForm = $("#account-form");
const displayNameField = $("#display-name-field");
const giftForm = $("#gift-form");
const settingsForm = $("#tree-settings-form");

const accountStatus = $("#account-status");
const settingsStatus = $("#settings-status");
const giftStatus = $("#form-status");

const accountPanel = $("#account-panel");
const pricingPanel = $("#pricing-panel");
const ownerPanel = $("#owner-panel");
const treeSection = $(".tree-section");
const giftPanel = $("#gift-panel");
const logoutButton = $("#logout-button");

let currentUser = null;
let currentTree = null;
let giftsChannel = null;
let routeVersion = 0;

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

function stopGiftSubscription() {
  if (giftsChannel) {
    db.removeChannel(giftsChannel);
    giftsChannel = null;
  }
}

function hideAllSections() {
  accountPanel.hidden = true;
  pricingPanel.hidden = true;
  ownerPanel.hidden = true;
  treeSection.hidden = true;
  giftPanel.hidden = true;
  logoutButton.hidden = true;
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
  const thisRoute = ++routeVersion;

  const requestedSlug =
    new URLSearchParams(window.location.search).get("tree");

  let tree = null;

  if (requestedSlug) {
    const { data, error } = await db
      .from("trees")
      .select("*")
      .eq("slug", requestedSlug)
      .eq("is_public", true)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      throw new Error("Este árbol no existe o no está publicado.");
    }

    tree = data;

  } else if (currentUser) {
    tree = await ensureOwnerTree(currentUser);

  } else {
    currentTree = null;
    stopGiftSubscription();
    hideAllSections();
    accountPanel.hidden = false;
    pricingPanel.hidden = false;
    return;
  }

  if (thisRoute !== routeVersion) return;

  currentTree = tree;
  showTree(tree);
}

function showTree(tree) {
  const isOwner =
    !!currentUser && currentUser.id === tree.owner_id;

  hideAllSections();

  treeSection.hidden = false;

  if (isOwner) {
    ownerPanel.hidden = false;
    logoutButton.hidden = false;
    giftPanel.hidden = true;

    settingsForm.elements.title.value = tree.title || "";
    settingsForm.elements.owner_name.value = tree.owner_name || "";
    settingsForm.elements.recipient_name.value =
      tree.recipient_name || "";
   

    const link = new URL(window.location.href);
    link.search = "";
    link.searchParams.set("tree", tree.slug);

    $("#tree-link").value = link.toString();

  } else {
    giftPanel.hidden = false;
  }

  $("#tree-heading").textContent =
    `Regalitos bajo ${tree.title}`;

  $("#tree-description").textContent =
    tree.recipient_name
      ? `Con cariño para ${tree.recipient_name}.`
      : "Cada regalo confirmado aparecerá aquí.";

  
const paymentInfo = $("#payment-info");

if (paymentInfo) {
  if (tree.qr_url) {
    paymentInfo.innerHTML = `
      Escanea este QR para enviar tu regalo 💚
      <img
        src="${tree.qr_url}"
        alt="QR de pago"
        style="width:220px;max-width:100%;display:block;margin:15px auto;"
      >
    `;
  } else {
    paymentInfo.textContent =
      "El propietario todavía no ha agregado su QR de pago.";
  }
}

  message(giftStatus, "");
  message(settingsStatus, "");

  loadGifts();
  subscribeToGifts();
  tick();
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

  const treeId = currentTree.id;
  const grid = $("#gift-grid");

  grid.textContent = "Cargando regalitos…";

  const { data, error } = await db
    .from("gifts")
    .select("id,sender,kind,message,created_at")
    .eq("tree_id", treeId)
    .order("created_at", { ascending: true });

  if (!currentTree || currentTree.id !== treeId) return;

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
  stopGiftSubscription();

  if (!currentTree) return;

  const treeId = currentTree.id;

  giftsChannel = db
    .channel(`gift-updates-${treeId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "gifts",
        filter: `tree_id=eq.${treeId}`
      },
      () => loadGifts()
    )
    .subscribe();
}

// REGISTRO E INICIO DE SESIÓN

accountForm.addEventListener("submit", async event => {
  event.preventDefault();

  const mode = event.submitter?.dataset.mode || "login";
  const form = new FormData(accountForm);

  const email = String(form.get("email") || "").trim();
  const password = String(form.get("password") || "");
  const displayName =
    String(form.get("display_name") || "").trim();

  const buttons = accountForm.querySelectorAll("button");
  buttons.forEach(button => button.disabled = true);

  message(accountStatus, "Conectando…");

  try {
    if (mode === "signup") {
      const { data, error } = await db.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: displayName || email.split("@")[0]
          }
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

      message(accountStatus, "¡Cuenta creada correctamente!");

    } else {
      const { error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      message(accountStatus, "¡Bienvenido a tu espacio navideño!");
    }

  } catch (error) {
    message(accountStatus, "Error: " + error.message);

  } finally {
    buttons.forEach(button => button.disabled = false);
  }
});

// GUARDAR PERSONALIZACIÓN

settingsForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser || !currentTree) return;

  const form = new FormData(settingsForm);

  const qrFile = $("#qr-file")?.files?.[0];
let qrUrl = currentTree.qr_url || "";

if (qrFile) {
  const extension = qrFile.name.split(".").pop().toLowerCase();
  const filePath = `${currentUser.id}/${Date.now()}.${extension}`;

  const { error: uploadError } = await db.storage
    .from("tree-qrs")
    .upload(filePath, qrFile, {
      upsert: true,
      contentType: qrFile.type
    });

  if (uploadError) {
    message(settingsStatus, "Error al subir QR: " + uploadError.message);
    return;
  }

  const { data: publicData } = db.storage
    .from("tree-qrs")
    .getPublicUrl(filePath);

  qrUrl = publicData.publicUrl;
}

const changes = {
  title: String(form.get("title") || "").trim(),
  owner_name: String(form.get("owner_name") || "").trim(),
  recipient_name: String(form.get("recipient_name") || "").trim(),
  qr_url: qrUrl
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

// REGALOS

giftForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentTree) {
    message(giftStatus, "No hay un árbol seleccionado.");
    return;
  }

  const form = new FormData(giftForm);

  const entry = {
    tree_id: currentTree.id,
    sender: String(form.get("sender") || "").trim(),
    recipient: String(form.get("recipient") || "").trim() || null,
    kind: form.get("kind"),
    message: String(form.get("message") || "").trim(),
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

// CERRAR SESIÓN

logoutButton.addEventListener("click", async () => {
  message(settingsStatus, "Cerrando sesión…");

  const { error } = await db.auth.signOut();

  if (error) {
    message(settingsStatus, "No se pudo cerrar sesión: " + error.message);
  }
});

// COPIAR ENLACE

$("#copy-tree-link").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#tree-link").value);
    message(settingsStatus, "¡Enlace copiado! 💚");

  } catch {
    message(settingsStatus, "Selecciona y copia el enlace manualmente.");
    $("#tree-link").select();
  }
});

// CUENTA REGRESIVA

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

// INICIO DE LA APLICACIÓN

async function startApp() {
  try {
    const { data, error } = await db.auth.getSession();

    if (error) throw error;

    currentUser = data.session?.user || null;

    await loadCurrentTree();
    tick();

  } catch (error) {
    console.error("Error iniciando la aplicación:", error);

    hideAllSections();

    accountPanel.hidden = !currentUser;

    const grid = $("#gift-grid");
    if (grid) {
      grid.textContent =
        "No pudimos cargar la aplicación: " + error.message;
    }
  }
}

db.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
    setTimeout(async () => {
      try {
        currentUser = session?.user || null;
        await loadCurrentTree();

      } catch (error) {
        console.error("Error al cambiar de sesión:", error);
        message(accountStatus, error.message);
      }
    }, 0);
  }
});

startApp();
