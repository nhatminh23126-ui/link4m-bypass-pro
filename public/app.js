const $ = (s) => document.querySelector(s);

async function api(path, data) {
  let response;
  try {
    response = await fetch(path, {
      method: data ? "POST" : "GET",
      headers: data ? { "Content-Type": "application/json" } : {},
      body: data ? JSON.stringify(data) : undefined,
      credentials: "same-origin"
    });
  } catch (error) {
    throw new Error("Không kết nối được máy chủ. Hãy tải lại trang và thử lại.");
  }
  const raw = await response.text();
  let result = {};
  try { result = raw ? JSON.parse(raw) : {}; }
  catch { throw new Error("Máy chủ trả về dữ liệu không hợp lệ (HTTP " + response.status + ")."); }
  if (!response.ok) throw new Error(result.error || ("Lỗi máy chủ HTTP " + response.status));
  return result;
}

function msg(value) {
  const target = $("#authMsg");
  if (target) target.textContent = value;
}

document.querySelectorAll("[data-tab]").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-tab]").forEach(item => item.classList.toggle("active", item === button));
    $("#loginForm").hidden = button.dataset.tab !== "login";
    $("#registerForm").hidden = button.dataset.tab !== "register";
    msg("");
  });
});

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}
const escapeAttr = escapeHtml;

async function showApp() {
  try {
    const data = await api("/api/me");
    $("#auth").hidden = true;
    $("#app").hidden = false;
    $("#who").textContent = "Xin chào, " + data.user.username;
    $("#stats").textContent = "Tổng số link đã kiểm tra: " + data.count;
    const rows = await api("/api/history");
    $("#history").innerHTML = rows.map(item =>
      `<article><b>${escapeHtml(item.status)}</b><br><b>Link gốc:</b> ${escapeHtml(item.input_url)}<br>${item.final_url ? `<b>Link đích:</b> <a href="${escapeAttr(item.final_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.final_url)}</a>` : `<b>Link đích:</b> Chưa tìm thấy`}<br><span class="muted">${escapeHtml(item.created_at)}</span></article>`
    ).join("") || "Chưa có lịch sử.";
  } catch (error) {
    $("#auth").hidden = false;
    $("#app").hidden = true;
    msg("Chưa mở được trang chủ: " + (error.message || "Không xác nhận được phiên đăng nhập.") + " Hãy thử đăng nhập lại.");
  }
}

async function handleAuth(form, endpoint, successText) {
  const button = form.querySelector('button[type="submit"], button:not([type])');
  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());
  msg(successText);
  if (button) button.disabled = true;
  try {
    await api(endpoint, payload);
    msg("Thành công! Đang mở tài khoản...");
    await showApp();
  } catch (error) {
    msg(error.message || "Không thể thực hiện. Vui lòng thử lại.");
  } finally {
    if (button) button.disabled = false;
  }
}

$("#loginForm").addEventListener("submit", event => {
  event.preventDefault();
  handleAuth(event.currentTarget, "/api/login", "Đang đăng nhập...");
});
$("#registerForm").addEventListener("submit", event => {
  event.preventDefault();
  handleAuth(event.currentTarget, "/api/register", "Đang gửi yêu cầu đăng ký...");
});

$("#logout").addEventListener("click", async () => {
  try { await api("/api/logout", {}); location.reload(); }
  catch (error) { msg(error.message); }
});

$("#resolveForm").addEventListener("submit", async event => {
  event.preventDefault();
  const url = new FormData(event.currentTarget).get("url");
  const box = $("#result");
  box.hidden = false;
  box.textContent = "Đang kiểm tra...";
  try {
    const data = await api("/api/resolve", { url });
    box.textContent = "Đã tìm thấy link đích. Đang chuyển trang...";
    if (!data.finalUrl || !/^https?:\\/\\//i.test(data.finalUrl)) throw new Error("Không tìm được địa chỉ trang đích hợp lệ.");
    window.location.assign(data.finalUrl);
  } catch (error) {
    box.textContent = error.message;
  }
});

showApp();
