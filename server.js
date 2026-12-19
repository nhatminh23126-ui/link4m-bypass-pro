import express from "express";
import session from "express-session";
import SQLiteStoreFactory from "connect-sqlite3";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import helmet from "helmet";
import dns from "node:dns/promises";
import net from "node:net";

const app = express();
// Render terminates HTTPS at its proxy; trust it so secure session cookies are set.
app.set("trust proxy", 1);
const SQLiteStore = SQLiteStoreFactory(session);
const db = new Database(process.env.DB_PATH || "./data.sqlite");
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL,
 email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS history(
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL,
 input_url TEXT NOT NULL, final_url TEXT, status TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES users(id)
);`);
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.urlencoded({extended:false, limit:"20kb"}));
app.use(express.json({limit:"20kb"}));
app.use(session({
 secret: process.env.SESSION_SECRET || "change-this-secret-before-deploy",
 resave:false, saveUninitialized:false,
 store:new SQLiteStore({db:"sessions.sqlite", dir:"./"}),
 cookie:{httpOnly:true, sameSite:"lax", secure:process.env.NODE_ENV==="production", maxAge:7*86400000}
}));
app.use(express.static("public"));

const userByLogin = db.prepare("SELECT * FROM users WHERE username=? OR email=?");
function requireAuth(req,res,next){ if(!req.session.userId) return res.status(401).json({error:"Bạn cần đăng nhập."}); next(); }
function privateIp(ip){
 if(net.isIPv4(ip)) return ip.startsWith("10.") || ip.startsWith("127.") || ip.startsWith("192.168.") || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || ip==="0.0.0.0";
 if(net.isIPv6(ip)) return ip==="::1" || ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:");
 return true;
}
async function validatePublicUrl(value){
 let u; try{u=new URL(value)}catch{throw new Error("URL không hợp lệ.");}
 if(!["http:","https:"].includes(u.protocol)) throw new Error("Chỉ hỗ trợ HTTP/HTTPS.");
 if(u.username || u.password) throw new Error("Không nhận URL có thông tin đăng nhập.");
 const records=await dns.lookup(u.hostname,{all:true}).catch(()=>[]);
 if(!records.length || records.some(x=>privateIp(x.address))) throw new Error("Tên miền không hợp lệ hoặc trỏ tới mạng nội bộ.");
 return u;
}
function saveLoginSession(req,res,payload){
 req.session.save(err=>{
  if(err){ console.error("Session save failed:",err); return res.status(500).json({error:"Không lưu được phiên đăng nhập. Hãy thử đăng nhập lại."}); }
  res.json(payload);
 });
}
app.post("/api/register", async (req,res)=>{
 const {username,email,password}=req.body||{};
 if(!/^[a-zA-Z0-9_]{3,24}$/.test(username||"")) return res.status(400).json({error:"Tên tài khoản cần 3–24 ký tự chữ, số hoặc _."});
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email||"")) return res.status(400).json({error:"Email không hợp lệ."});
 if(typeof password!=="string" || password.length<8 || password.length>72) return res.status(400).json({error:"Mật khẩu cần 8–72 ký tự."});
 try{
  const hash=await bcrypt.hash(password,12);
  const info=db.prepare("INSERT INTO users(username,email,password_hash) VALUES(?,?,?)").run(username,email.toLowerCase(),hash);
  req.session.userId=info.lastInsertRowid;
  saveLoginSession(req,res,{ok:true,username});
 }catch{res.status(409).json({error:"Tên tài khoản hoặc email đã được sử dụng."});}
});
app.post("/api/login", async (req,res)=>{
 const login=String(req.body.login||"").trim();
 const row=userByLogin.get(login,login.toLowerCase());
 if(!row || !(await bcrypt.compare(String(req.body.password||""),row.password_hash))) return res.status(401).json({error:"Sai tài khoản hoặc mật khẩu."});
 req.session.userId=row.id; saveLoginSession(req,res,{ok:true,username:row.username});
});
app.post("/api/logout",(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/me",requireAuth,(req,res)=>{
 const u=db.prepare("SELECT username,email FROM users WHERE id=?").get(req.session.userId);
 const count=db.prepare("SELECT COUNT(*) n FROM history WHERE user_id=?").get(req.session.userId).n;
 res.json({user:u,count});
});
app.get("/api/history",requireAuth,(req,res)=>{
 res.json(db.prepare("SELECT input_url,final_url,status,created_at FROM history WHERE user_id=? ORDER BY id DESC LIMIT 50").all(req.session.userId));
});
// This resolves ordinary HTTP redirects only; it does not defeat ad gates, CAPTCHA,
// login requirements, timers, payment walls, or site access controls.
app.post("/api/resolve",requireAuth,async(req,res)=>{
 const input=String(req.body.url||"").trim();
 try{
  let current=await validatePublicUrl(input);
  let response, hops=0;
  while(hops<8){
   response=await fetch(current,{method:"GET",redirect:"manual",signal:AbortSignal.timeout(10000),headers:{"User-Agent":"Link4M-Pro-Link-Inspector/1.0"}});
   if([301,302,303,307,308].includes(response.status) && response.headers.get("location")){
    const next=new URL(response.headers.get("location"),current);
    current=await validatePublicUrl(next.href); hops++; continue;
   }
   break;
  }
  const finalUrl=current.href;
  const status=response?.status===200 ? "Đã truy cập đích" : `HTTP ${response?.status ?? "unknown"}`;
  db.prepare("INSERT INTO history(user_id,input_url,final_url,status) VALUES(?,?,?,?)").run(req.session.userId,input,finalUrl,status);
  res.json({ok:true,finalUrl,status,hops,note:"Chỉ theo dõi chuyển hướng HTTP thông thường. Nếu trang yêu cầu CAPTCHA, đăng nhập, chờ quảng cáo hoặc nhiệm vụ, bạn cần tự hoàn tất."});
 }catch(e){
  db.prepare("INSERT INTO history(user_id,input_url,status) VALUES(?,?,?)").run(req.session.userId,input,"Không xử lý được");
  res.status(400).json({error:e.message||"Không thể xử lý link."});
 }
});
app.get("/health",(req,res)=>res.json({ok:true}));
const port=process.env.PORT||3000;
app.listen(port,"0.0.0.0",()=>console.log(`Link4M PRO listening on ${port}`));
