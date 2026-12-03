// The sign-in (spec 028): the password goes to this server once, over https, and comes back as a cookie this script cannot read.
const form = document.getElementById("form"); const said = document.getElementById("said"); const field = document.getElementById("password");
form.addEventListener("submit", async (e) => {
  e.preventDefault(); said.textContent = "";
  const button = form.querySelector("button"); button.disabled = true;
  try {
    const r = await fetch("/ops/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: field.value }) });
    if (r.ok) { location.replace("/ops"); return; }
    said.textContent = r.status === 429 ? "Too many tries. Wait a minute and try again." : r.status === 401 ? "That is not the password." : "The server could not sign you in.";
    field.select();
  } catch { said.textContent = "The server did not answer."; }
  button.disabled = false;
});
