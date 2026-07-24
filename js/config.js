/* ============================================================
   KONFIGURASI APLIKASI e-LEMBUR
   ------------------------------------------------------------
   URL backend TIDAK disimpan di sini (rahasia). Placeholder
   "__APPS_SCRIPT_URL__" otomatis diganti GitHub Actions saat
   deploy, dari Secret APPS_SCRIPT_URL.
   Tanpa login: identitas menempel pada perangkat (HP) ini.
   ============================================================ */

const CONFIG = {
  APPS_SCRIPT_URL: "__APPS_SCRIPT_URL__",

  OFFSET_JAM: 9,
  LABEL_ZONA: "WIT"
};

/* ---------- ID Perangkat (dibuat sekali, disimpan lokal) ---------- */
function getDeviceId() {
  let id = localStorage.getItem("lembur_device_id");
  if (!id) {
    id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
      : "dev-" + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    localStorage.setItem("lembur_device_id", id);
  }
  return id;
}

/* ---------- API ---------- */
const API = {
  belumDikonfigurasi: function () {
    var u = CONFIG.APPS_SCRIPT_URL;
    return !u || u.indexOf("http") !== 0;
  },
  post: function (payload) {
    if (payload.deviceId === undefined) payload.deviceId = getDeviceId();
    return fetch(CONFIG.APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); });
  }
};
