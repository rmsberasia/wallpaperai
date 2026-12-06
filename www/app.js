document.addEventListener("DOMContentLoaded", async () => {
  const SUPABASE_URL = "https://yolnyhkiqmbjqgfegemg.supabase.co";
  const SUPABASE_KEY = "sb_publishable_59lPsNJYkErSqo7ot1v7ew_QKRmmhL4";
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  const splashScreen = document.getElementById("splashScreen");
  const splashBarFill = document.getElementById("splashBarFill");
  const gridWrap = document.getElementById("gridWrap");
  const grid = document.getElementById("wallpaperGrid");
  const emptyMsg = document.getElementById("emptyMsg");
  const pageTitle = document.getElementById("pageTitle");
  const pills = document.querySelectorAll(".pill");
  const navItems = document.querySelectorAll(".nav-item");
  const sortBtn = document.getElementById("sortBtn");
  const refreshBtn = document.getElementById("refreshBtn");
  const retryWrap = document.getElementById("retryWrap");
  const retryBtn = document.getElementById("retryBtn");

  const previewModal = document.getElementById("previewModal");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const modalImgWrap = document.querySelector(".modal-img-wrap");
  const modalImg = document.getElementById("modalImg");
  const modalFavBtn = document.getElementById("modalFavBtn");
  const modalShareBtn = document.getElementById("modalShareBtn");
  const modalDownloadBtn = document.getElementById("modalDownloadBtn");
  const modalSetBtn = document.getElementById("modalSetBtn");
  const modalToast = document.getElementById("modalToast");

  const setSheet = document.getElementById("setSheet");
  const sheetCancel = document.getElementById("sheetCancel");

  const ICON_CLOCK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>';
  const ICON_FLAME =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z"></path></svg>';

  let wallpapers = [];
  let favorites = JSON.parse(localStorage.getItem("wallpaperai_favs") || "[]");
  let activeCat = "EXPLORE";
  let activeNav = "home";
  let selectedWp = null;
  let toastTimer = null;
  let sortMode = "latest"; // "latest" | "popular"
  let loadFailed = false;
  const CACHE_KEY = "wallpaperai_cache_v1";

  const cardCache = new Map();

  function safeNativeToast(message) {
    try {
      if (window.FreeApp && typeof window.FreeApp.toast === "function") {
        window.FreeApp.toast(message);
      }
    } catch (_) {}
  }

  function safeVibrate() {
    try {
      if (window.FreeApp && typeof window.FreeApp.vibrate === "function") {
        window.FreeApp.vibrate();
      } else if (navigator.vibrate) {
        navigator.vibrate(40);
      }
    } catch (_) {}
  }

  function setSplashProgress(percent) {
    if (splashBarFill) splashBarFill.style.width = `${percent}%`;
  }

  function hideSplashScreen() {
    setSplashProgress(100);
    setTimeout(() => {
      if (splashScreen) splashScreen.classList.add("hide");
    }, 120);
  }

  function showToast(text, duration = 2600) {
    if (modalToast) {
      modalToast.textContent = text;
      modalToast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => modalToast.classList.remove("show"), duration);
    }
    safeNativeToast(text);
  }

  function startCardLoad(card) {
    if (!card || card.dataset.requested === "1") return;
    card.dataset.requested = "1";
    card.classList.add("loading");

    const img = card.querySelector("img");
    const realSrc = card.dataset.src;
    if (!img || !realSrc) return;

    img.onload = () => {
      if (typeof img.decode === "function") {
        img.decode().catch(() => {}).finally(() => {
          card.classList.remove("loading");
          card.classList.add("loaded");
        });
      } else {
        card.classList.remove("loading");
        card.classList.add("loaded");
      }
    };

    img.onerror = () => {
      card.classList.remove("loading");
      card.classList.add("loaded");
    };

    img.src = realSrc;
  }

  const scrollLoadObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const card = entry.target;
        observer.unobserve(card);
        startCardLoad(card);
      });
    },
    { root: gridWrap, rootMargin: "450px 0px", threshold: 0.01 }
  );

  function checkVisibleCardsOnScroll() {
    const wrapRect = gridWrap.getBoundingClientRect();
    const triggerBottom = wrapRect.bottom + 450;
    const triggerTop = wrapRect.top - 250;

    grid.querySelectorAll(".wp-card").forEach((card) => {
      if (card.dataset.requested === "1") return;
      const rect = card.getBoundingClientRect();
      if (rect.top <= triggerBottom && rect.bottom >= triggerTop) {
        scrollLoadObserver.unobserve(card);
        startCardLoad(card);
      }
    });
  }

  gridWrap.addEventListener("scroll", checkVisibleCardsOnScroll, { passive: true });

  async function trackAppInstall() {
    try {
      let deviceId = localStorage.getItem("wallpaperai_device_id");
      if (!deviceId) {
        deviceId = "dev_" + Date.now() + "_" + Math.random().toString(36).slice(2, 10);
        localStorage.setItem("wallpaperai_device_id", deviceId);
      }
      if (localStorage.getItem("wallpaperai_install_logged") === "1") return;

      const { error } = await db
        .from("app_installs")
        .upsert([{ device_id: deviceId }], { onConflict: "device_id", ignoreDuplicates: true });

      if (!error) localStorage.setItem("wallpaperai_install_logged", "1");
    } catch (_) {}
  }

  async function updateWallpaperMetric(wp, field, delta) {
    if (!wp || wp.id === undefined || wp.id === null) return;
    const currentVal = Number(wp[field] || 0);
    const nextVal = Math.max(0, currentVal + delta);
    wp[field] = nextVal;

    try {
      await db.from("wallpapers").update({ [field]: nextVal }).eq("id", wp.id);
    } catch (_) {}
  }

  function saveFavorites() {
    localStorage.setItem("wallpaperai_favs", JSON.stringify(favorites));
  }

  function isFav(id) {
    return favorites.includes(String(id));
  }

  function syncCardHeart(id) {
    const key = String(id);
    const cachedCard = cardCache.get(key);
    if (!cachedCard) return;
    const badge = cachedCard.querySelector(".fav-badge");
    if (!badge) return;
    const saved = isFav(key);
    badge.classList.toggle("saved", saved);
    badge.textContent = saved ? "♥" : "♡";
  }

  function toggleFav(wp) {
    if (!wp) return;
    safeVibrate();
    const key = String(wp.id);

    if (isFav(key)) {
      favorites = favorites.filter((item) => item !== key);
      updateWallpaperMetric(wp, "likes_count", -1);
    } else {
      favorites.push(key);
      updateWallpaperMetric(wp, "likes_count", 1);
    }

    saveFavorites();
    syncModalFavBtn();
    syncCardHeart(key);

    if (activeNav === "favorites") renderActiveView();
  }

  function syncModalFavBtn() {
    if (!selectedWp) return;
    modalFavBtn.classList.toggle("active", isFav(selectedWp.id));
  }

  /* ---------- Preview modal ---------- */

  function openModal(wp) {
    selectedWp = wp;
    const key = String(wp.id ?? wp.image_url);
    const cachedCard = cardCache.get(key);
    const cachedImg = cachedCard ? cachedCard.querySelector("img") : null;

    modalDownloadBtn.classList.remove("done");
    modalToast.classList.remove("show");
    syncModalFavBtn();

    if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
      modalImgWrap.classList.add("ready");
      modalImg.src = cachedImg.src;
    } else {
      modalImgWrap.classList.remove("ready");
      modalImg.src = wp.image_url;
    }

    previewModal.classList.add("open");
    try { history.pushState({ modal: 1 }, ""); } catch (_) {}
  }

  function hideModal() {
    closeSheet();
    previewModal.classList.remove("open");
    modalImg.src = "";
    selectedWp = null;
  }

  function closeModal() {
    if (!previewModal.classList.contains("open")) return;
    if (history.state && history.state.modal) {
      history.back(); // popstate handler hides it
    } else {
      hideModal();
    }
  }

  // Phone Back button closes preview instead of exiting the app
  window.addEventListener("popstate", () => {
    if (previewModal.classList.contains("open")) hideModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  modalImg.addEventListener("load", () => {
    modalImgWrap.classList.add("ready");
  });

  /* ---------- Set wallpaper (Home / Lock / Both) ---------- */

  function openSheet() {
    if (selectedWp) setSheet.classList.add("open");
  }

  function closeSheet() {
    setSheet.classList.remove("open");
  }

  // Android app calls this after trying to set the wallpaper
  window.onWallpaperResult = function (ok) {
    showToast(ok ? "✓ वॉलपेपर लग गया" : "वॉलपेपर नहीं लग पाया, दोबारा कोशिश करें", 3200);
  };

  function applyWallpaper(target) {
    if (!selectedWp || !selectedWp.image_url) return;
    safeVibrate();

    const bridge = window.AndroidWallpaper;
    if (bridge && typeof bridge.setWallpaper === "function") {
      showToast("वॉलपेपर लग रहा है…", 5000);
      try {
        bridge.setWallpaper(selectedWp.image_url, target); // "home" | "lock" | "both"
        updateWallpaperMetric(selectedWp, "downloads_count", 1);
      } catch (_) {
        showToast("वॉलपेपर नहीं लग पाया");
      }
    } else {
      showToast("ये बटन सिर्फ़ इंस्टॉल किए गए एप (APK) में चलेगा", 3200);
    }
  }

  modalSetBtn.addEventListener("click", openSheet);
  sheetCancel.addEventListener("click", closeSheet);
  setSheet.addEventListener("click", (e) => {
    if (e.target === setSheet) closeSheet();
  });
  setSheet.querySelectorAll("[data-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeSheet();
      applyWallpaper(btn.dataset.target);
    });
  });

  /* ---------- Download ---------- */

  async function downloadWallpaper(wp) {
    if (!wp || !wp.image_url) {
      showToast("Wallpaper not found!");
      return;
    }

    safeVibrate();
    const fileName = `WallpaperAI_${(wp.category || "art").toLowerCase()}_${wp.id || Date.now()}.jpg`;
    updateWallpaperMetric(wp, "downloads_count", 1);

    try {
      const response = await fetch(wp.image_url, { mode: "cors" });
      if (!response.ok) throw new Error("Fetch failed");

      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();

      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

      modalDownloadBtn.classList.add("done");
      setTimeout(() => modalDownloadBtn.classList.remove("done"), 1400);
      showToast("Gallery / Downloads mein save ho gaya!");
    } catch (_) {
      window.open(wp.image_url, "_blank");
      showToast("Wallpaper open kiya gaya hai, wahan se save karein.");
    }
  }

  /* ---------- Cards & views ---------- */

  function getOrCreateCard(wp) {
    const key = String(wp.id ?? wp.image_url);
    if (cardCache.has(key)) return cardCache.get(key);

    const card = document.createElement("div");
    card.className = "wp-card";
    card.dataset.src = wp.image_url || "";

    const img = document.createElement("img");
    img.alt = wp.category || "Wallpaper";
    img.decoding = "async";

    const favBadge = document.createElement("button");
    favBadge.className = "fav-badge" + (isFav(wp.id) ? " saved" : "");
    favBadge.type = "button";
    favBadge.textContent = isFav(wp.id) ? "♥" : "♡";
    favBadge.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFav(wp);
    });

    card.addEventListener("click", () => openModal(wp));
    card.appendChild(img);
    card.appendChild(favBadge);

    cardCache.set(key, card);
    return card;
  }

  function renderActiveView() {
    const list = wallpapers.filter((item) => {
      const cat = (item.category || "").toUpperCase();
      const navOk = activeNav !== "favorites" || isFav(item.id);
      const catOk = activeNav === "favorites" || activeCat === "EXPLORE" || cat === activeCat;
      return navOk && catOk;
    });

    if (sortMode === "popular") {
      const score = (w) => Number(w.downloads_count || 0) * 2 + Number(w.likes_count || 0);
      list.sort((a, b) => score(b) - score(a));
    }

    grid.replaceChildren();

    const showError = loadFailed && wallpapers.length === 0;
    emptyMsg.classList.toggle("show", list.length === 0);
    retryWrap.classList.toggle("show", showError);
    emptyMsg.textContent = showError
      ? "Internet / server problem. Dobara try karein."
      : activeNav === "favorites"
        ? "No favorites saved yet."
        : "No wallpapers in this category yet.";

    const fragment = document.createDocumentFragment();
    const pendingCards = [];

    list.forEach((wp) => {
      const card = getOrCreateCard(wp);
      fragment.appendChild(card);
      if (card.dataset.requested !== "1") pendingCards.push(card);
    });

    grid.appendChild(fragment);

    pendingCards.slice(0, 6).forEach((card) => startCardLoad(card));
    pendingCards.slice(6).forEach((card) => scrollLoadObserver.observe(card));
  }

  /* ---------- Data ---------- */

  function readCache() {
    try {
      const data = JSON.parse(localStorage.getItem(CACHE_KEY) || "[]");
      return Array.isArray(data) ? data : [];
    } catch (_) {
      return [];
    }
  }

  function writeCache(list) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  async function fetchWallpapers() {
    const { data, error } = await db
      .from("wallpapers")
      .select("*")
      .order("id", { ascending: false });

    if (error || !Array.isArray(data)) throw error || new Error("bad data");
    wallpapers = data;
    loadFailed = false;
    writeCache(data);
  }

  async function initApp() {
    setSplashProgress(40);
    trackAppInstall();

    const splashGuard = setTimeout(hideSplashScreen, 7000);

    const cached = readCache();
    if (cached.length) {
      wallpapers = cached;
      renderActiveView();
      hideSplashScreen();
    }

    setSplashProgress(70);
    try {
      await fetchWallpapers();
    } catch (_) {
      loadFailed = true;
      if (!cached.length) wallpapers = [];
      else showToast("Offline mode: purane wallpapers dikh rahe hain");
    }

    clearTimeout(splashGuard);
    renderActiveView();
    checkVisibleCardsOnScroll();
    hideSplashScreen();
  }

  async function reloadData() {
    refreshBtn.classList.add("spin");
    try {
      await fetchWallpapers();
      showToast("Updated ✓");
    } catch (_) {
      loadFailed = true;
      showToast("Refresh nahi ho paya, internet check karein");
    }
    refreshBtn.classList.remove("spin");
    renderActiveView();
    checkVisibleCardsOnScroll();
  }

  /* ---------- Events ---------- */

  pills.forEach((pill) => {
    pill.addEventListener("click", () => {
      activeNav = "home";
      pageTitle.textContent = "WallpaperAI";
      navItems.forEach((b) => b.classList.toggle("active", b.dataset.nav === "home"));
      pills.forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      activeCat = pill.dataset.cat;
      gridWrap.scrollTop = 0;
      renderActiveView();
      checkVisibleCardsOnScroll();
    });
  });

  navItems.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.nav;
      navItems.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      activeNav = target;
      pageTitle.textContent = target === "favorites" ? "Favorites" : "WallpaperAI";
      gridWrap.scrollTop = 0;
      renderActiveView();
      checkVisibleCardsOnScroll();
    });
  });

  modalFavBtn.addEventListener("click", () => {
    if (selectedWp) toggleFav(selectedWp);
  });

  modalDownloadBtn.addEventListener("click", () => {
    downloadWallpaper(selectedWp);
  });

  modalShareBtn.addEventListener("click", async () => {
    if (!selectedWp) return;
    const url = selectedWp.image_url;
    try {
      if (navigator.share) {
        await navigator.share({ title: "WallpaperAI", text: "Check this wallpaper!", url });
        return;
      }
    } catch (_) {
      return; // user cancelled
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast("Link copy ho gaya ✓");
    } catch (_) {
      showToast(url, 4000);
    }
  });

  // Double-tap the wallpaper to like it
  let lastTap = 0;
  modalImgWrap.addEventListener("click", () => {
    const now = Date.now();
    if (now - lastTap < 300 && selectedWp) {
      if (!isFav(selectedWp.id)) toggleFav(selectedWp);
      const pop = document.createElement("div");
      pop.className = "heart-pop";
      pop.textContent = "♥";
      modalImgWrap.appendChild(pop);
      setTimeout(() => pop.remove(), 750);
      lastTap = 0;
    } else {
      lastTap = now;
    }
  });

  sortBtn.addEventListener("click", () => {
    sortMode = sortMode === "latest" ? "popular" : "latest";
    sortBtn.innerHTML =
      (sortMode === "latest" ? ICON_CLOCK : ICON_FLAME) +
      "<span>" + (sortMode === "latest" ? "Latest" : "Popular") + "</span>";
    gridWrap.scrollTop = 0;
    renderActiveView();
    checkVisibleCardsOnScroll();
  });

  refreshBtn.addEventListener("click", reloadData);
  retryBtn.addEventListener("click", reloadData);

  closeModalBtn.addEventListener("click", closeModal);
  previewModal.addEventListener("click", (e) => {
    if (e.target === previewModal) closeModal();
  });

  await initApp();
});
