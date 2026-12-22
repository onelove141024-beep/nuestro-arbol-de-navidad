```javascript
// Configuración de Supabase
const SUPABASE_URL = "https://cbfbbcpwmwdyzdswrwku.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_tTzYK24V0ZpipbmXVkMnJw_OQw-Ght1";

// Árbol de Santiago 2026
const TREE_ID = "115823cb-f55d-4a72-a8fc-cf12869977ba";

const CHRISTMAS_UNLOCK = new Date("2026-12-25T00:00:00-05:00");

const configured =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_ANON_KEY.includes("PEGA_AQUI");

const db = configured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const grid = document.querySelector("#gift-grid");
const status = document.querySelector("#form-status");

function locked() {
  return new Date() < CHRISTMAS_UNLOCK;
}

function renderGift(g) {
  const el = document.createElement("article");
  el.className = "gift";

  const icon = document.createElement("div");
  icon.className = "box-icon";
  icon.textContent = "🎁";

  const title = document.createElement("strong");
  title.textContent = g.sender || "Regalo especial";

  const tag = document.createElement("span");
  tag.textContent = locked()
    ? "Cerradito hasta Navidad"
    : (g.kind || "Sorpresa");

  el.append(icon, title, tag);

  if (!locked() && g.message) {
    const msg = document.createElement("p");
    msg.textContent = g.message;
    el.append(msg);
  }

  return el;
}

async function loadGifts() {
  if (!db) {
    grid.innerHTML =
      '<p class="muted">Falta conectar la base de datos.</p>';
    return;
  }

  const { data, error } = await db
    .from("gifts")
    .select("id,sender,kind,message,created_at")
    .eq("tree_id", TREE_ID)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Error de Supabase:", error);
    grid.textContent = "Error: " + error.message;
    return;
  }

  grid.replaceChildren();

  if (!data.length) {
    grid.innerHTML =
      '<p class="muted">Aún no hay regalitos. ¡Sé el primero!</p>';
    return;
  }

  data.forEach(g => grid.append(renderGift(g)));
}

document.querySelector("#gift-form").addEventListener("submit", async e => {
  e.preventDefault();

  if (!db) {
    status.textContent = "Falta configurar la base de datos.";
    return;
  }

  const f = new FormData(e.currentTarget);

  const entry = {
    tree_id: TREE_ID,
    sender: f.get("sender").trim(),
    recipient: f.get("recipient").trim() || null,
    kind: f.get("kind"),
    message: f.get("message").trim(),
    amount: Number(f.get("amount") || 0)
  };

  status.textContent = "Guardando tu regalo…";

  const { error } = await db.from("gifts").insert(entry);

  if (error) {
    console.error("Error al guardar regalo:", error);
    status.textContent =
      "No se pudo guardar: " + error.message;
    return;
  }

  status.textContent =
    "¡Tu regalo ya está bajo el árbol! Gracias por tu cariño 💚";

  e.currentTarget.reset();
  await loadGifts();
});

function tick() {
  const el = document.querySelector("#countdown");

  if (locked()) {
    const ms = CHRISTMAS_UNLOCK - new Date();
    const days = Math.ceil(ms / 86400000);
    el.textContent =
      `🎄 Los regalos se abrirán el 25 de diciembre. Faltan ${days} días.`;
  } else {
    el.textContent =
      "✨ ¡Llegó Navidad! Ya pueden abrir sus regalitos.";
  }
}

tick();
loadGifts();

if (db) {
  db.channel("gift-updates")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "gifts",
        filter: `tree_id=eq.${TREE_ID}`
      },
      loadGifts
    )
    .subscribe();
}
```
