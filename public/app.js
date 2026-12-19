
const $=s=>document.querySelector(s);
async function api(path,data){
 const r=await fetch(path,{method:data?"POST":"GET",credentials:"same-origin",headers:data?{"Content-Type":"application/json"}:{},body:data?JSON.stringify(data):undefined});
 let j; try{j=await r.json()}catch{throw Error("Máy chủ trả về dữ liệu không hợp lệ (HTTP "+r.status+").")}
 if(!r.ok)throw Error(j.error||("Yêu cầu thất bại (HTTP "+r.status+")."));
 return j
}
function msg(s){$("#authMsg").textContent=s}
document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("active",x===b));$("#loginForm").hidden=b.dataset.tab!=="login";$("#registerForm").hidden=b.dataset.tab!=="register";msg("")});
async function showApp(){
 try{
  const d=await api("/api/me");
  $("#auth").hidden=true; $("#app").hidden=false;
  $("#who").textContent="Xin chào, "+d.user.username;
  $("#stats").textContent="Tổng số link đã kiểm tra: "+d.count;
  try{
   const rows=await api("/api/history");
   $("#history").innerHTML=rows.map(x=>`<article><b>${escapeHtml(x.status)}</b><br>${escapeHtml(x.input_url)}<br>${x.final_url?`→ <a href="${escapeAttr(x.final_url)}" target="_blank" rel="noopener">Mở link đích</a>`:""}<br><span class="muted">${escapeHtml(x.created_at)}</span></article>`).join("")||"Chưa có lịch sử.";
  }catch(err){ $("#history").textContent="Không tải được lịch sử: "+err.message; }
  return true;
 }catch(err){
  $("#auth").hidden=false; $("#app").hidden=true;
  if(err.message!=="Bạn cần đăng nhập.") msg("Không mở được trang chủ: "+err.message);
  return false;
 }
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}const escapeAttr=escapeHtml;
$("#loginForm").onsubmit=async e=>{
 e.preventDefault(); const f=new FormData(e.target); const btn=e.submitter||e.target.querySelector("button");
 btn.disabled=true; btn.textContent="Đang đăng nhập..."; msg("Đang kiểm tra tài khoản...");
 try{await api("/api/login",Object.fromEntries(f)); msg("Đăng nhập thành công, đang mở trang chủ..."); await showApp();}
 catch(x){msg(x.message);}
 finally{btn.disabled=false;btn.textContent="Đăng nhập";}
};
$("#registerForm").onsubmit=async e=>{
 e.preventDefault(); const f=new FormData(e.target); const btn=e.submitter||e.target.querySelector("button");
 btn.disabled=true; btn.textContent="Đang tạo tài khoản...";
 try{await api("/api/register",Object.fromEntries(f)); msg("Tạo tài khoản thành công, đang mở trang chủ..."); await showApp();}
 catch(x){msg(x.message);}
 finally{btn.disabled=false;btn.textContent="Tạo tài khoản";}
};
$("#logout").onclick=async()=>{await api("/api/logout",{});location.reload()};
async function inspectUrl(url, box){
 box.hidden=false; box.textContent="Đang kiểm tra chuyển hướng HTTP...";
 try{
  const d=await api("/api/resolve",{url});
  box.innerHTML=`<b>${escapeHtml(d.status)}</b><p>Địa chỉ đang được kiểm tra: <a target="_blank" rel="noopener" href="${escapeAttr(d.finalUrl)}">${escapeHtml(d.finalUrl)}</a></p><small>${escapeHtml(d.note)}</small>`;
  const assist=document.createElement("section");
  assist.className="result";
  assist.innerHTML='<hr><b>Nếu trang yêu cầu CAPTCHA, quảng cáo hoặc nhiệm vụ</b><p>Hãy mở link gốc, tự hoàn tất các bước mà trang yêu cầu, rồi sao chép URL đích bạn được chuyển tới và dán vào ô bên dưới. Công cụ không tự giải CAPTCHA hoặc bỏ qua thời gian/nhiệm vụ bắt buộc.</p><p><a id="openOriginal" target="_blank" rel="noopener">Mở link gốc để tiếp tục</a></p><form id="manualDestination"><input name="destination" type="url" placeholder="Dán URL sau khi bạn hoàn tất bước xác minh" required><button class="primary" type="submit">Kiểm tra link đích</button></form>';
  const link=assist.querySelector("#openOriginal"); link.href=url;
  assist.querySelector("#manualDestination").addEventListener("submit",async ev=>{
   ev.preventDefault();
   const destination=new FormData(ev.currentTarget).get("destination");
   await inspectUrl(destination,assist);
  });
  box.appendChild(assist);
  await showApp();
 }catch(err){box.textContent=err.message;}
}
$("#resolveForm").onsubmit=async e=>{
 e.preventDefault();
 const url=new FormData(e.target).get("url");
 await inspectUrl(url,$("#result"));
};
showApp();
