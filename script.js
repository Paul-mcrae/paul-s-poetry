/* PAUL'S POETRY — resilient reader + Supabase edition
   IMPORTANT: keep the PUBLIC publishable key from your existing script.js.
   Never use a Supabase service_role or secret key in browser code. */
(() => {
  "use strict";

  const SUPABASE_URL = "https://akvhhoaxpnpvzhdebimr.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "PASTE_YOUR_EXISTING_PUBLIC_PUBLISHABLE_KEY_HERE";

  const $ = id => document.getElementById(id);
  const status = (message, type="") => {
    const el = $("status");
    if (!el) return;
    el.textContent = message;
    el.className = "notice" + (type ? " " + type : "");
  };
  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])
  );

  let db = null;
  let poems = [];
  let source = "none";
  let editingId = null;
  let currentUser = null;
  let backendReady = false;

  function clock() {
    const now = new Date();
    $("clock").textContent = now.toLocaleTimeString("en-UG", {
      timeZone:"Africa/Kampala",hour:"2-digit",minute:"2-digit",second:"2-digit"
    });
    $("dateLine").textContent = now.toLocaleDateString("en-UG", {
      timeZone:"Africa/Kampala",weekday:"long",year:"numeric",month:"long",day:"numeric"
    }) + " · Uganda time";
  }

  function readerId() {
    try {
      let id = localStorage.getItem("pp_reader_id");
      if (!id) {
        id = (crypto && crypto.randomUUID) ? crypto.randomUUID() :
          "reader-" + Date.now() + "-" + Math.random().toString(16).slice(2);
        localStorage.setItem("pp_reader_id", id);
      }
      return id;
    } catch (_) {
      return "temporary-" + Date.now();
    }
  }

  // Read old browser-saved poems without changing or deleting any browser data.
  function recoverLocalPoems() {
    const keys = [
      "paul_poems_real", "paul_poems", "pauls_poems",
      "poems", "poetry", "poetryData", "paulPoems"
    ];
    const found = [];
    const seen = new Set();

    function collect(value) {
      if (typeof value === "string") {
        try { value = JSON.parse(value); } catch (_) { return; }
      }
      if (value && !Array.isArray(value) && typeof value === "object") {
        if (Array.isArray(value.poems)) value = value.poems;
        else if (Array.isArray(value.data)) value = value.data;
        else if (Array.isArray(value.items)) value = value.items;
        else value = Object.values(value);
      }
      if (!Array.isArray(value)) return;

      value.forEach((item, index) => {
        if (typeof item === "string") {
          const body = item.trim();
          if (!body) return;
          const key = "Untitled poem|" + body;
          if (seen.has(key)) return;
          seen.add(key);
          found.push({id:"local-" + found.length,title:"Untitled poem",body,is_premium:false});
          return;
        }
        if (!item || typeof item !== "object") return;
        const title = item.title || item.name || item.poemTitle || item.heading || item.poem_name;
        const body = item.body || item.content || item.poem || item.text || item.description || item.poemText;
        if (!title || !body) return;
        const cleanTitle = String(title).trim();
        const cleanBody = String(body).trim();
        if (!cleanTitle || !cleanBody) return;
        const key = cleanTitle + "|" + cleanBody;
        if (seen.has(key)) return;
        seen.add(key);
        found.push({
          id:"local-" + (item.id || found.length + "-" + index),
          title:cleanTitle,
          body:cleanBody,
          is_premium:false
        });
      });
    }

    try {
      keys.forEach(key => {
        const raw = localStorage.getItem(key);
        if (raw) collect(raw);
      });
    } catch (_) {}
    return found;
  }

  function saveBackup() {
    const backup = {
      product:"PAUL'S POETRY",
      created_at:new Date().toISOString(),
      source,
      poems:poems.map(p => ({title:p.title,body:p.body,is_premium:!!p.is_premium}))
    };
    const blob = new Blob([JSON.stringify(backup,null,2)], {type:"application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pauls-poetry-backup.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    status("Your poem backup has been prepared on this device.", "success");
  }

  function poemUrl(id) {
    const url = new URL(location.href);
    url.hash = "poem-" + id;
    return url.toString();
  }

  async function copyPoemLink(id) {
    const url = poemUrl(id);
    try {
      await navigator.clipboard.writeText(url);
      alert("Poem link copied.");
    } catch (_) {
      window.prompt("Copy this poem link:", url);
    }
  }

  async function sharePoem(id,title) {
    const url = poemUrl(id);
    try {
      if (navigator.share) await navigator.share({title,text:"Read “"+title+"” on PAUL'S POETRY",url});
      else await copyPoemLink(id);
    } catch (e) {
      if (e && e.name !== "AbortError") await copyPoemLink(id);
    }
  }

  async function loadRemotePoems() {
    const {data,error} = await db.from("pp_poems")
      .select("id,title,body,is_premium,created_at")
      .order("created_at",{ascending:false});
    if (error) throw error;
    poems = data || [];
    source = "supabase";
    backendReady = true;
    renderPoems();
    $("poemCount").textContent = poems.length + (poems.length === 1 ? " poem" : " poems");
    status("Poetry library connected. Your collection is up to date.", "success");
  }

  async function trackVisit() {
    if (!backendReady) return;
    const {data,error} = await db.rpc("pp_track_visit",{p_reader_id:readerId()});
    if (error) throw error;
    if (data) {
      $("totalVisits").textContent = Number(data.total_visits || 0).toLocaleString();
      $("uniqueReaders").textContent = Number(data.unique_readers || 0).toLocaleString();
      $("onlineReaders").textContent = Number(data.online_readers || 0).toLocaleString();
    }
  }

  async function refreshStats() {
    if (!backendReady) return;
    const {data,error} = await db.rpc("pp_public_stats");
    if (error || !data) return;
    $("totalVisits").textContent = Number(data.total_visits || 0).toLocaleString();
    $("uniqueReaders").textContent = Number(data.unique_readers || 0).toLocaleString();
    $("onlineReaders").textContent = Number(data.online_readers || 0).toLocaleString();
  }

  async function loadEngagement(id,card) {
    if (!backendReady || String(id).startsWith("local-")) return;
    const [likesResult,likedResult,commentsResult] = await Promise.all([
      db.from("pp_likes").select("*",{count:"exact",head:true}).eq("poem_id",id),
      db.from("pp_likes").select("id").eq("poem_id",id).eq("reader_id",readerId()).maybeSingle(),
      db.from("pp_comments").select("id,display_name,body,created_at")
        .eq("poem_id",id).order("created_at",{ascending:true})
    ]);
    if (likesResult.error || likedResult.error || commentsResult.error) return;
    const likes = likesResult.count || 0;
    const liked = !!likedResult.data;
    const likeBtn = card.querySelector("[data-like]");
    likeBtn.dataset.liked = liked ? "1" : "0";
    likeBtn.textContent = (liked ? "♥ Liked · " : "♡ Like · ") + likes;
    const comments = commentsResult.data || [];
    card.querySelector("[data-comment-count]").textContent = comments.length;
    card.querySelector("[data-comments]").innerHTML = comments.map(c =>
      `<div class="comment"><b>${escapeHTML(c.display_name || "Reader")}</b><p>${escapeHTML(c.body)}</p><small class="muted">${new Date(c.created_at).toLocaleString()}</small></div>`
    ).join("") || '<p class="muted">No comments yet. Start a thoughtful conversation.</p>';
  }

  function renderPoems() {
    const container = $("poemsContainer");
    const query = ($("poemSearch").value || "").trim().toLowerCase();
    const visible = poems.filter(p =>
      String(p.title || "").toLowerCase().includes(query) ||
      String(p.body || "").toLowerCase().includes(query)
    );

    $("poemCount").textContent = visible.length + (visible.length === 1 ? " poem" : " poems");
    if (!visible.length) {
      container.innerHTML = `<div class="empty-state">${poems.length ? "No poems match that search." : "No poems were found in the online library or supported local backup keys. No existing browser data has been deleted."}</div>`;
      return;
    }

    container.innerHTML = visible.map(p => `
      <article class="poem" id="poem-${escapeHTML(p.id)}">
        ${p.is_premium ? '<div class="premium-label">✦ PRO COLLECTION</div>' : ""}
        <h3>${escapeHTML(p.title)}</h3>
        <div class="poem-body">${escapeHTML(p.body)}</div>
        <div class="actions">
          ${source === "supabase" ? `
            <button class="btn" data-like type="button">♡ Like · …</button>
            <button class="btn" data-toggle-comments type="button">Comments · <span data-comment-count>0</span></button>
          ` : '<span class="small-note">Local recovery preview · reactions are paused until the library is connected.</span>'}
          <button class="btn" data-share type="button">↗ Share</button>
          <button class="btn" data-copy type="button">Copy link</button>
        </div>
        ${source === "supabase" ? `
          <div class="comment-area hidden">
            <input class="field" data-name maxlength="40" placeholder="Display name (optional)">
            <textarea class="field" data-body rows="3" maxlength="1000" placeholder="Write a respectful comment…"></textarea>
            <button class="btn gold" data-post type="button">Post comment</button>
            <div data-comments></div>
          </div>` : ""}
      </article>
    `).join("");

    container.querySelectorAll(".poem").forEach(card => {
      const id = card.id.slice(5);
      card.querySelector("[data-share]").addEventListener("click",() => sharePoem(id,card.querySelector("h3").textContent));
      card.querySelector("[data-copy]").addEventListener("click",() => copyPoemLink(id));
      if (source === "supabase") {
        loadEngagement(id,card).catch(() => {});
        card.querySelector("[data-like]").addEventListener("click",() => toggleLike(id,card));
        card.querySelector("[data-toggle-comments]").addEventListener("click",() =>
          card.querySelector(".comment-area").classList.toggle("hidden"));
        card.querySelector("[data-post]").addEventListener("click",() => postComment(id,card));
      }
    });

    if (location.hash.startsWith("#poem-")) {
      setTimeout(() => document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView(),250);
    }
  }

  async function toggleLike(id,card) {
    const {data:existing,error:findError} = await db.from("pp_likes")
      .select("id").eq("poem_id",id).eq("reader_id",readerId()).maybeSingle();
    if (findError) return alert("Could not check your like. Please try again.");
    const result = existing
      ? await db.from("pp_likes").delete().eq("id",existing.id)
      : await db.from("pp_likes").insert({poem_id:id,reader_id:readerId()});
    if (result.error) return alert("Your reaction could not be saved. Please try again.");
    await loadEngagement(id,card);
  }

  async function postComment(id,card) {
    const body = card.querySelector("[data-body]").value.trim();
    const name = card.querySelector("[data-name]").value.trim() || "Reader";
    if (!body) return alert("Please write a comment first.");
    const {error} = await db.from("pp_comments").insert({
      poem_id:id,reader_id:readerId(),display_name:name,body
    });
    if (error) return alert("Your comment could not be posted. Please try again.");
    card.querySelector("[data-body]").value = "";
    await loadEngagement(id,card);
  }

  function showAdminMessage(message,isError=false) {
    const el = $("adminMessage");
    el.textContent = message;
    el.classList.remove("hidden");
    el.className = "notice" + (isError ? " error" : " success");
  }

  async function isAdmin(userId) {
    const {data,error} = await db.from("pp_admins").select("user_id").eq("user_id",userId).maybeSingle();
    return !error && !!data;
  }

  async function showAdmin() {
    $("adminPanel").style.display = "block";
    $("adminPanel").scrollIntoView({behavior:"smooth"});
    if (!backendReady) {
      $("authBox").classList.remove("hidden");
      $("adminTools").classList.add("hidden");
      showAdminMessage("The shared database is not ready yet. Finish the Supabase SQL setup first.",true);
      return;
    }
    const {data:{user}} = await db.auth.getUser();
    currentUser = user;
    if (user && await isAdmin(user.id)) await openAdminTools();
    else {
      $("authBox").classList.remove("hidden");
      $("adminTools").classList.add("hidden");
    }
  }

  async function openAdminTools() {
    $("authBox").classList.add("hidden");
    $("adminTools").classList.remove("hidden");
    await Promise.all([loadAdminStats(),renderManage(),renderAdminComments()]);
  }

  async function loadAdminStats() {
    const [likes,comments,stats] = await Promise.all([
      db.from("pp_likes").select("*",{count:"exact",head:true}),
      db.from("pp_comments").select("*",{count:"exact",head:true}),
      db.rpc("pp_public_stats")
    ]);
    $("adminLikes").textContent = likes.count ?? "—";
    $("adminComments").textContent = comments.count ?? "—";
    if (!stats.error && stats.data) $("adminVisits").textContent = stats.data.total_visits ?? "—";
  }

  async function renderManage() {
    const {data,error} = await db.from("pp_poems").select("id,title,is_premium").order("created_at",{ascending:false});
    if (error) return showAdminMessage("Could not load poem management.",true);
    $("managePoems").innerHTML = (data || []).map(p =>
      `<div class="comment"><b>${escapeHTML(p.title)}</b> ${p.is_premium ? "· PRO" : ""}
      <div class="actions"><button class="btn" data-edit="${p.id}" type="button">Edit</button>
      <button class="btn" data-delete="${p.id}" type="button">Delete</button></div></div>`
    ).join("");
    $("managePoems").querySelectorAll("[data-edit]").forEach(b =>
      b.addEventListener("click",() => editPoem(b.dataset.edit)));
    $("managePoems").querySelectorAll("[data-delete]").forEach(b =>
      b.addEventListener("click",() => deletePoem(b.dataset.delete)));
  }

  async function renderAdminComments() {
    const {data,error} = await db.from("pp_comments")
      .select("id,display_name,body,created_at,pp_poems(title)")
      .order("created_at",{ascending:false}).limit(30);
    if (error) return;
    $("adminCommentsList").innerHTML = (data || []).map(c =>
      `<div class="comment"><b>${escapeHTML(c.display_name)}</b> · ${escapeHTML(c.pp_poems?.title || "Poem")}
      <p>${escapeHTML(c.body)}</p><button class="btn" data-remove-comment="${c.id}" type="button">Remove</button></div>`
    ).join("") || '<p class="muted">No comments yet.</p>';
    $("adminCommentsList").querySelectorAll("[data-remove-comment]").forEach(b =>
      b.addEventListener("click",async () => {
        if (!confirm("Remove this comment?")) return;
        const {error:removeError} = await db.from("pp_comments").delete().eq("id",b.dataset.removeComment);
        if (removeError) showAdminMessage("Could not remove comment.",true);
        else { await renderAdminComments(); await loadAdminStats(); }
      }));
  }

  async function editPoem(id) {
    const {data,error} = await db.from("pp_poems").select("*").eq("id",id).single();
    if (error) return showAdminMessage("Could not load poem.",true);
    editingId = id;
    $("poemTitle").value = data.title;
    $("poemBody").value = data.body;
    $("poemPremium").checked = !!data.is_premium;
    $("formHeading").textContent = "Edit poem";
    $("savePoem").textContent = "Save changes";
    $("poemTitle").scrollIntoView({behavior:"smooth",block:"center"});
  }

  async function deletePoem(id) {
    if (!confirm("Delete this poem and its associated engagement?")) return;
    const {error} = await db.from("pp_poems").delete().eq("id",id);
    if (error) return showAdminMessage("Delete failed. Check database permissions.",true);
    await loadRemotePoems();
    await renderManage();
    await loadAdminStats();
    showAdminMessage("Poem deleted.");
  }

  async function savePoem() {
    const title = $("poemTitle").value.trim();
    const body = $("poemBody").value.trim();
    if (!title || !body) return showAdminMessage("Enter both a title and poem.",true);
    const payload = {title,body,is_premium:$("poemPremium").checked};
    const result = editingId
      ? await db.from("pp_poems").update(payload).eq("id",editingId)
      : await db.from("pp_poems").insert(payload);
    if (result.error) return showAdminMessage("Save failed. Check administrator permissions.",true);
    editingId = null;
    $("poemTitle").value = "";
    $("poemBody").value = "";
    $("poemPremium").checked = false;
    $("formHeading").textContent = "Publish a poem";
    $("savePoem").textContent = "Publish poem";
    await loadRemotePoems();
    await renderManage();
    showAdminMessage("Poem saved and published.");
  }

  async function login() {
    const email = $("adminEmail").value.trim();
    const password = $("adminPassword").value;
    const {data,error} = await db.auth.signInWithPassword({email,password});
    if (error) return showAdminMessage("Sign-in failed. Check your details.",true);
    if (!await isAdmin(data.user.id)) {
      await db.auth.signOut();
      return showAdminMessage("This account is not registered as a site administrator.",true);
    }
    currentUser = data.user;
    await openAdminTools();
    showAdminMessage("Signed in successfully.");
  }

  async function logout() {
    await db.auth.signOut();
    currentUser = null;
    $("adminTools").classList.add("hidden");
    $("authBox").classList.remove("hidden");
  }

  async function changePassword() {
    const password = $("newAdminPassword").value;
    if (password.length < 8) return showAdminMessage("Use at least 8 characters.",true);
    const {error} = await db.auth.updateUser({password});
    if (error) return showAdminMessage("Password update failed.",true);
    $("newAdminPassword").value = "";
    showAdminMessage("Password updated.");
  }

  async function init() {
    $("year").textContent = new Date().getFullYear();
    clock();
    setInterval(clock,1000);
    $("backupButton").addEventListener("click",saveBackup);
    $("poemSearch").addEventListener("input",renderPoems);
    $("adminOpen").addEventListener("click",showAdmin);
    $("adminClose").addEventListener("click",() => $("adminPanel").style.display = "none");
    $("loginButton").addEventListener("click",login);
    $("logoutButton").addEventListener("click",logout);
    $("savePoem").addEventListener("click",savePoem);
    $("changePassword").addEventListener("click",changePassword);
    $("cancelEdit").addEventListener("click",() => {
      editingId = null;
      $("poemTitle").value = "";
      $("poemBody").value = "";
      $("poemPremium").checked = false;
      $("formHeading").textContent = "Publish a poem";
      $("savePoem").textContent = "Publish poem";
    });

    const keyReady = SUPABASE_PUBLISHABLE_KEY &&
      !SUPABASE_PUBLISHABLE_KEY.includes("PASTE_YOUR_EXISTING");
    if (window.supabase && keyReady) {
      try {
        db = window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
        await loadRemotePoems();
        try { await trackVisit(); await refreshStats(); }
        catch (statsError) { console.warn("Visitor statistics are not ready:",statsError); }
        setInterval(() => refreshStats().catch(() => {}),60000);
        return;
      } catch (dbError) {
        console.warn("Shared library unavailable; checking this browser's saved poems.",dbError);
      }
    }

    poems = recoverLocalPoems();
    source = poems.length ? "local" : "none";
    if (poems.length) {
      renderPoems();
      status(
        "Showing " + poems.length +
        " poem(s) recovered from this browser. Save a backup now. Shared features will work after Supabase is configured.",
        "success"
      );
    } else {
      renderPoems();
      status(
        "The shared library is not connected and no poems were found in the supported local backup keys. Do not clear browser data; we can investigate other recovery routes.",
        "error"
      );
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
 
