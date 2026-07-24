/**
 * Konfigurasi & lapisan API untuk e-Lembur Poltek KP Sorong.
 *
 * URL Apps Script disuntik saat deploy oleh GitHub Actions
 * (mengganti penanda %%APPS_SCRIPT_URL%% dengan isi Secret APPS_SCRIPT_URL).
 * Untuk uji coba lokal, ganti sementara nilai APPS_SCRIPT_URL di bawah.
 */
(function () {
  "use strict";

  var CONFIG = {
    APPS_SCRIPT_URL: "%%APPS_SCRIPT_URL%%",
    NAMA_APP: "e-Lembur — Poltek KP Sorong",
    VERSI: "1.0.0",
    KEY_DEVICE: "lembur_device_id",
    KEY_ADMIN_DEVICE: "lembur_admin_device"
  };

  /** ID perangkat unik & stabil, disimpan di localStorage. */
  function getDeviceId() {
    var id = "";
    try { id = window.localStorage.getItem(CONFIG.KEY_DEVICE) || ""; } catch (e) {}
    if (!id) {
      id = "dev-" + Date.now().toString(36) + "-" +
        Math.floor(Math.random() * 1e9).toString(36);
      try { window.localStorage.setItem(CONFIG.KEY_DEVICE, id); } catch (e) {}
    }
    return id;
  }

  /**
   * Kirim permintaan ke backend. Selalu menyertakan action + deviceId.
   * Memakai Content-Type text/plain agar tidak memicu preflight CORS
   * (pola standar Google Apps Script Web App).
   * @return {Promise<Object>}
   */
  function post(action, payload) {
    payload = payload || {};
    payload.action = action;
    payload.deviceId = getDeviceId();
    if (!CONFIG.APPS_SCRIPT_URL || CONFIG.APPS_SCRIPT_URL.indexOf("%%") === 0) {
      return Promise.reject(new Error("URL backend belum dikonfigurasi (APPS_SCRIPT_URL)."));
    }
    return fetch(CONFIG.APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json();
    });
  }

  window.CONFIG = CONFIG;
  window.getDeviceId = getDeviceId;
  window.API = { post: post };
})();
