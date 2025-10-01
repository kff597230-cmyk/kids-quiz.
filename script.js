/* ================== script.js (موسع بالإضافات المطلوبة) ================== */

/* ================== إعدادات - غيّر القيم هنا قبل التشغيل ================== */
const USERS_BIN_ID = "68d9751a43b1c97be9533ff7"; // bin لتخزين حسابات الدخول: {username,password,role,stage}
const USERDATA_BIN_ID = "68d97a9bd0ea881f408e3674"; // bin لتخزين بيانات شخصية: {username,phone,birthdate,photo}
const USERRESULTS_BIN_ID = "68d9896bae596e708fff0a10";
// ======= جديد لا تنس تغيّره بـ Bin ID بتاعك =======
const ADMIN_CONFIG_BIN_ID = "68daf5aad0ea881f408f9ae3";

// bin لتخزين نتائج كل المستخدمين
const API_KEY = "$2a$10$wTX4NeG7hamsQFvPqAi37ukVtUMqnK.yKu9lCAlWXjENFkEvMsPwe";
/* ===================================================================== */

/* ---------- البيانات والحالة ---------- */
const STAGES = {
  "مرحلة اولى وتانية": { questions: "68d8c7d843b1c97be9528b6c", timer: 300 },
  "مرحلة ثالثة ورابعة": { questions: "68d988b4ae596e708fff09a1", timer: 600 },
  "مرحلة خامسة وسادسة": { questions: "68d988d343b1c97be9535046", timer: 900 },
  "مرحلة إعدادى وثانوى": { questions: "68d988f9d0ea881f408e41af", timer: 1200 },
  "مرحلة الراعى الصالح": { questions: "68d98912ae596e708fff09dc", timer: 600 }
};

let currentUser = null;
let currentUserData = null;
let currentStage = null;
let questions = [];
let currentQuestionIndex = 0;
let score = 0;
let timerInterval = null;
let remainingSeconds = 0;
let quizRunning = false;
let userAnswers = [];

/* أصوات */
const correctSound = document.getElementById("correctSound");
const wrongSound = document.getElementById("wrongSound");

/* ---------- أدوات تتبع للمطور ---------- */
function trapLog(tag, obj) {
  try {
    console.groupCollapsed(`TRACE: ${tag}`);
    console.log(obj);
    console.groupEnd();
  } catch (e) {}
}
function trapError(tag, err) {
  try {
    console.groupCollapsed(`ERROR: ${tag}`);
    console.error(err);
    console.groupEnd();
  } catch (e) {}
}

/* ---------- إخفاء / إظهار الشاشات + animation helper ---------- */
function hideAllScreens() {
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.add("hidden"));
}
function animateElementOnce(el, className = "animate-in") {
  if (!el) return;
  el.classList.remove(className);
  // force reflow
  void el.offsetWidth;
  el.classList.add(className);
  function cleanup() {
    el.removeEventListener("animationend", cleanup);
    // keep class or remove for reuse? نتركها لكن يمكن إزالتها إذا أردت:
    el.classList.remove(className);
  }
  el.addEventListener("animationend", cleanup);
}

/* ---------- JSONBin helpers ---------- */
async function fetchBin(binId) {
  trapLog("fetchBin", binId);
  try {
    const res = await fetch(`https://api.jsonbin.io/v3/b/${binId}/latest`, {
      headers: { "X-Master-Key": API_KEY }
    });
    const json = await res.json();
    return json.record || [];
  } catch (err) {
    trapError("fetchBin", err);
    alert("حدث خطأ أثناء جلب البيانات من JSONBin");
    return [];
  }
}
async function saveBin(binId, data) {
  trapLog("saveBin", {
    binId,
    length: Array.isArray(data) ? data.length : "obj"
  });
  try {
    const res = await fetch(`https://api.jsonbin.io/v3/b/${binId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Master-Key": API_KEY
      },
      body: JSON.stringify(data)
    });
    return res;
  } catch (err) {
    trapError("saveBin", err);
    alert("حدث خطأ أثناء حفظ البيانات إلى JSONBin");
    throw err;
  }
}

/* ================== التسجيل / فتح شاشات (مع animation) ================== */
function openRegister() {
  hideAllScreens();
  document.getElementById("register-screen").classList.remove("hidden");
  // animate the register box
  const box = document.getElementById("register-box");
  animateElementOnce(box, "animate-in");
}
function backToLogin() {
  hideAllScreens();
  document.getElementById("auth-screen").classList.remove("hidden");
  animateElementOnce(document.getElementById("auth-box"), "animate-in");
}

/* ================= Avatar picker setup ================= */
function setupAvatarPickers() {
  // register picker
  document.querySelectorAll(".avatar-picker").forEach((wrap) => {
    wrap.querySelectorAll("img.avatar-option").forEach((img) => {
      img.addEventListener("click", (e) => {
        // clear siblings
        img.parentElement
          .querySelectorAll("img.avatar-option")
          .forEach((i) => i.classList.remove("selected"));
        img.classList.add("selected");
        // determine target hidden input or preview
        if (wrap.id === "register-avatar-picker") {
          document.getElementById("reg-avatar").value = img.dataset.url || "";
        } else if (wrap.id === "profile-avatar-picker") {
          // preview
          document.getElementById("profile-current-photo").src =
            img.dataset.url || "";
          // store selection temporarily in element dataset
          wrap.dataset.selected = img.dataset.url || "";
        }
      });
    });
  });
}

/* ================== تسجيل وإنشاء حساب ================== */
async function register() {
  const username = document.getElementById("reg-name").value.trim();
  const phone = document.getElementById("reg-phone").value.trim();
  const birth = document.getElementById("reg-birth").value;
  const photoFile = document.getElementById("reg-photo").files[0];
  const pass = document.getElementById("reg-pass").value;
  const pass2 = document.getElementById("reg-pass2").value;
  // في register() لما تنشئ حساب جديد، ضيف coins = 0

  const stage = document.getElementById("reg-stage")
    ? document.getElementById("reg-stage").value
    : "";
  const chosenAvatar = document.getElementById("reg-avatar").value || "";

  if (!username || !pass || !pass2 || !stage)
    return alert("من فضلك املأ الحقول المطلوبة (الاسم، المرحلة، كلمة السر).");
  if (pass !== pass2) return alert("كلمتا السر غير متطابقتين");

  trapLog("register_attempt", { username, stage });

  // check duplicate
  const users = await fetchBin(USERS_BIN_ID);
  if (users.find((u) => u.username === username))
    return alert("هذا الاسم مستخدم مسبقًا");

  // add to USERS bin
  users.push({ username, password: pass, role: "user", stage });
  await saveBin(USERS_BIN_ID, users);

  // prepare personal data
  // في register() لما تنشئ حساب جديد، ضيف coins = 0
  const userData = {
    username,
    phone: phone || "",
    birthdate: birth || "",
    photo: "",
    coins: 0 // ✅ بداية من 0
  };

  if (photoFile) {
    const reader = new FileReader();
    reader.onload = async (e) => {
      userData.photo = e.target.result;
      const darr = await fetchBin(USERDATA_BIN_ID);
      darr.push(userData);
      await saveBin(USERDATA_BIN_ID, darr);
      alert("تم إنشاء الحساب بنجاح ✅");
      backToLogin();
    };
    reader.readAsDataURL(photoFile);
  } else if (chosenAvatar) {
    // use chosen avatar URL
    userData.photo = chosenAvatar;
    const darr = await fetchBin(USERDATA_BIN_ID);
    darr.push(userData);
    await saveBin(USERDATA_BIN_ID, darr);
    alert("تم إنشاء الحساب بنجاح ✅");
    backToLogin();
  } else {
    const darr = await fetchBin(USERDATA_BIN_ID);
    darr.push(userData);
    await saveBin(USERDATA_BIN_ID, darr);
    alert("تم إنشاء الحساب بنجاح ✅");
    backToLogin();
  }
}

/* ================== تسجيل الدخول ================== */
async function login() {
  const username = document.getElementById("username").value.trim();
  const password = document.getElementById("password").value;
  if (!username || !password)
    return alert("من فضلك أدخل اسم المستخدم وكلمة السر");

  trapLog("login_attempt", { username });

  const users = await fetchBin(USERS_BIN_ID);
  const user = users.find(
    (u) => u.username === username && u.password === password
  );
  if (!user) return alert("خطأ في اسم المستخدم أو كلمة السر");

  currentUser = user;
  const userdataArr = await fetchBin(USERDATA_BIN_ID);
  currentUserData = userdataArr.find((d) => d.username === username) || {
    username,
    phone: "",
    birthdate: "",
    photo: "",
    coins: 0 // ✅ بداية من 0
  };

  trapLog("login_success", currentUser);

  // navigate by role
  if (!user) {
    alert("❌ انت لست مدرج ضمن قائمة المستخدمين");
    return;
  }

  if (user.role === "subadmin") {
    // دخول المشرف الفرعي
    hideAllScreens();
    document.getElementById("subadmin-home").classList.remove("hidden");
    document.getElementById("subadmin-stage").innerText =
      user.stage || "غير محددة";
    loadStageConfig(user.stage);
    renderSubAdminUsers();
    renderStageResults();
  } else if (user.role === "user") {
    // دخول المستخدم العادي
    hideAllScreens();
    document.getElementById("user-home").classList.remove("hidden");
    enterUserHome();
  } else {
    // لو الدور مش معروف
    alert("❌ انت لست مدرج ضمن قائمة المستخدمين");
  }
}

/* ================== واجهة المستخدم: home/sidebar ================== */
async function enterUserHome() {
  updateSidebar();
  await loadStageInfo(currentUser.stage);
  // compute and render badges
  renderBadges();
  // ✅ خلي الـ sidebar يظهر أول ما يخش
  const sidebar = document.getElementById("main-sidebar");
  sidebar.classList.remove("slide-in");
  void sidebar.offsetWidth; // force reflow
  sidebar.classList.add("slide-in");
}

function updateSidebar() {
  const photoEl = document.getElementById("user-photo");
  const nameEl = document.getElementById("user-name");
  photoEl.src =
    currentUserData && currentUserData.photo
      ? currentUserData.photo
      : "https://i.postimg.cc/7ZQ7m6k9/default-avatar.png";
  nameEl.innerText = currentUser.username || "مستخدم";
  document.getElementById("user-coins").innerText = `💰 ${
    currentUserData.coins || 0
  }`;
}

async function renderBadges() {
  try {
    const medals =
      currentUserData && currentUserData.medals
        ? currentUserData.medals
        : { gold: 0, silver: 0, bronze: 0 };

    const container = document.getElementById("badges");
    container.innerHTML = `
			<div class="badge-chip">🥇 <span>${medals.gold}</span></div>
			<div class="badge-chip">🥈 <span>${medals.silver}</span></div>
			<div class="badge-chip">🥉 <span>${medals.bronze}</span></div>
		`;
  } catch (err) {
    trapError("renderBadges", err);
  }
}

/* ================== فتح/حفظ صفحة الحساب ================== */
function openProfile() {
  hideAllScreens();
  document.getElementById("profile-screen").classList.remove("hidden");
  animateElementOnce(document.getElementById("profile-box"), "animate-in");

  // fill fields
  document.getElementById("profile-current-photo").src =
    currentUserData.photo || "https://i.postimg.cc/7ZQ7m6k9/default-avatar.png";
  document.getElementById("profile-phone").value = currentUserData.phone || "";
  document.getElementById("profile-birth").value =
    currentUserData.birthdate || "";
  // make profile avatar picker reflect current photo (optional)
  const pwrap = document.getElementById("profile-avatar-picker");
  if (pwrap) {
    pwrap
      .querySelectorAll("img.avatar-option")
      .forEach((img) => img.classList.remove("selected"));
    pwrap.dataset.selected = "";
    pwrap.querySelectorAll("img.avatar-option").forEach((img) => {
      if (img.dataset.url === currentUserData.photo) {
        img.classList.add("selected");
        pwrap.dataset.selected = img.dataset.url;
      }
    });
  }
}

/* save profile edits (avatar or upload) */
async function saveProfile() {
  const newPhone = document.getElementById("profile-phone").value.trim();
  const newBirth = document.getElementById("profile-birth").value;
  const newPhotoFile = document.getElementById("profile-photo").files[0];
  const pwrap = document.getElementById("profile-avatar-picker");
  const chosenAvatar =
    pwrap && pwrap.dataset && pwrap.dataset.selected
      ? pwrap.dataset.selected
      : "";

  let photoData = currentUserData.photo || "";

  if (newPhotoFile) {
    const reader = new FileReader();
    reader.onload = async (e) => {
      photoData = e.target.result;
      await updateUserData(newPhone, newBirth, photoData);
    };
    reader.readAsDataURL(newPhotoFile);
  } else if (chosenAvatar) {
    photoData = chosenAvatar;
    await updateUserData(newPhone, newBirth, photoData);
  } else {
    await updateUserData(newPhone, newBirth, photoData);
  }
}

async function updateUserData(phone, birthdate, photo, coins) {
  const arr = await fetchBin(USERDATA_BIN_ID);
  const idx = arr.findIndex((d) => d.username === currentUser.username);
  if (idx >= 0) {
    arr[idx].phone = phone;
    arr[idx].birthdate = birthdate;
    arr[idx].photo = photo;
    // ✅ حافظ على الكوينز
    arr[idx].coins = currentUserData.coins || arr[idx].coins || 0;
  } else {
    arr.push({
      username: currentUser.username,
      phone,
      birthdate,
      photo,
      coins: currentUserData.coins || 0 // ✅ ضيف الكوينز مع المستخدم الجديد
    });
  }

  await saveBin(USERDATA_BIN_ID, arr);
  currentUserData = arr.find((d) => d.username === currentUser.username);
  updateSidebar();
  alert("✅ تم تحديث بيانات حسابك");
  backToHome();
}

/* ================== تحميل معلومات المرحلة قبل البدء ================== */
async function loadStageInfo(stageName) {
  trapLog("loadStageInfo", stageName);
  currentStage = stageName;
  document.getElementById("stage-title").innerText =
    stageName || "لم يتم تعيين مرحلة";

  const meta = STAGES[stageName];
  if (!meta) {
    document.getElementById("stage-details").innerText = "المرحلة غير معرفة";
    return;
  }

  // عدد الأسئلة من bin الخاص بالمرحلة
  const qs = await fetchBin(meta.questions);

  // جلب إعدادات المشرف الفرعي
  const configs = await fetchBin(ADMIN_CONFIG_BIN_ID);
  const cfg = configs.find((c) => c.stage === stageName) || {};

  // لو المشرف محدد وقت override نستخدمه
  const timerMinutes = cfg.timerOverride
    ? Math.round(cfg.timerOverride)
    : Math.round(meta.timer);

  document.getElementById(
    "stage-details"
  ).innerText = `عدد الأسئلة: ${qs.length} — الوقت: ${timerMinutes} ثانية`;
}

/* ================== بدء الاختبار ================== */
async function startQuiz() {
  if (!currentUser || !currentUser.stage)
    return alert("لا توجد مرحلة محددة لحسابك");
  currentStage = currentUser.stage;
  const meta = STAGES[currentStage];
  if (!meta) return alert("المرحلة غير معرفة");
  //---التحقق من attempts / schedule / timer override---
  questions = await fetchBin(meta.questions);
  if (!questions || questions.length === 0)
    return alert("لا توجد أسئلة لهذه المرحلة");
  // تحقق من قيود المشرف
  const configs = await fetchBin(ADMIN_CONFIG_BIN_ID);
  const cfg = configs.find((c) => c.stage === currentStage) || {};

  // 1) check schedule
  const now = new Date();
  if (cfg.start && new Date(cfg.start) > now)
    return alert("لم يبدأ وقت الاختبار بعد");
  if (cfg.end && new Date(cfg.end) < now) return alert("انتهى وقت الاختبار");

  // 2) attempts per day (مثال)
  if (cfg.attempts && cfg.attempts > 0) {
    const allResults = await fetchBin(USERRESULTS_BIN_ID);
    const todayCount = (allResults || []).filter(
      (r) =>
        r.username === currentUser.username &&
        r.stage === currentStage &&
        new Date(r.date).toDateString() === new Date().toDateString()
    ).length;
    if (todayCount >= cfg.attempts)
      return alert("وصلت لحد المحاولات المسموح بها اليوم");
  }

  // 3) timer override
  if (cfg.timerOverride && Number(cfg.timerOverride) > 0) {
    remainingSeconds = Number(cfg.timerOverride);
  } else {
    remainingSeconds = meta.timer;
  }
  //-------------------

  currentQuestionIndex = 0;
  score = 0;
  userAnswers = [];
  quizRunning = true;

  hideAllScreens();
  document.getElementById("quiz-screen").classList.remove("hidden");
  animateElementOnce(document.getElementById("quiz-screen"), "animate-in");
  renderQuestion();
  startTimer();

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("beforeunload", onBeforeUnload);
  trapLog("quiz_started", { user: currentUser.username, stage: currentStage });
}

function startTimer() {
  updateTimerUI();
  timerInterval = setInterval(() => {
    remainingSeconds--;
    updateTimerUI();
    if (remainingSeconds <= 0) {
      endQuiz("انتهى الوقت");
    }
  }, 1000);
}
function updateTimerUI() {
  const mm = Math.floor(remainingSeconds / 60)
    .toString()
    .padStart(2, "0");
  const ss = (remainingSeconds % 60).toString().padStart(2, "0");
  document.getElementById("timer").innerText = `⏳ ${mm}:${ss}`;
}

function onVisibilityChange() {
  if (document.hidden && quizRunning) {
    trapLog("visibility_hidden", currentUser.username);
    endQuiz("غادر التبويب");
  }
}
function onBeforeUnload(e) {
  if (quizRunning) {
    trapLog("beforeunload", currentUser.username);
  }
}

/* عرض سؤال */
function renderQuestion() {
  if (currentQuestionIndex >= questions.length) {
    endQuiz("انتهت الأسئلة");
    return;
  }
  const q = questions[currentQuestionIndex];
  document.getElementById("question-text").innerText = `${
    currentQuestionIndex + 1
  }. ${q.text}`;
  const optsWrap = document.getElementById("options");
  optsWrap.innerHTML = "";
  q.options.forEach((opt, idx) => {
    const btn = document.createElement("button");
    btn.innerText = opt;
    btn.onclick = () => chooseOption(idx, btn, q.answer);
    optsWrap.appendChild(btn);
  });
  document.getElementById("score-counter").innerText = `النقاط: ${score}`;
}

/* اختيار إجابة */
function chooseOption(chosenIdx, btnEl, correctIdx) {
  if (!quizRunning) return;
  userAnswers.push({
    qIndex: currentQuestionIndex,
    chosen: chosenIdx,
    correct: correctIdx,
    text: questions[currentQuestionIndex].text,
    options: questions[currentQuestionIndex].options
  });

  if (chosenIdx === correctIdx) {
    btnEl.classList.add("correct");
    try {
      correctSound.currentTime = 0;
      correctSound.play();
    } catch (e) {}
    score++;

    // ✅ أضف الكود ده عشان تزود الكوينز
    currentUserData.coins = (currentUserData.coins || 0) + 5;
    updateSidebar();
  } else {
    btnEl.classList.add("wrong");
    try {
      wrongSound.currentTime = 0;
      wrongSound.play();
    } catch (e) {}
  }

  setTimeout(() => {
    currentQuestionIndex++;
    renderQuestion();
  }, 600);
}

/* ================== إنهاء الاختبار وحفظ النتيجة ================== */
async function endQuiz(reason = "انتهى") {
  if (!quizRunning) return;
  quizRunning = false;

  clearInterval(timerInterval);
  document.removeEventListener("visibilitychange", onVisibilityChange);
  window.removeEventListener("beforeunload", onBeforeUnload);

  const total = questions.length;
  const finalScore = score;
  // ✅ حفظ الكوينز بعد نهاية الكويز
  try {
    const arr = await fetchBin(USERDATA_BIN_ID);
    const idx = arr.findIndex((d) => d.username === currentUser.username);
    if (idx >= 0) {
      arr[idx].coins = currentUserData.coins || 0;
      await saveBin(USERDATA_BIN_ID, arr);
    }
  } catch (e) {
    trapError("save_coins", e);
  }

  try {
    const allResults = await fetchBin(USERRESULTS_BIN_ID);
    allResults.push({
      username: currentUser.username,
      stage: currentStage,
      date: new Date().toISOString(),
      score: finalScore,
      total,
      details: userAnswers,
      reason
    });
    await saveBin(USERRESULTS_BIN_ID, allResults);
    trapLog("saved_user_result", {
      username: currentUser.username,
      stage: currentStage,
      score: finalScore
    });
    await updateUserMedals(finalScore, total);
  } catch (err) {
    trapError("save_result", err);
  }
  // ✅ تحديث coins في JSONBin
  try {
    const arr = await fetchBin(USERDATA_BIN_ID);
    const idx = arr.findIndex((d) => d.username === currentUser.username);
    if (idx >= 0) {
      arr[idx].coins = currentUserData.coins || 0;
      await saveBin(USERDATA_BIN_ID, arr);
    }
  } catch (e) {
    console.error("coin update error", e);
  }

  showResult(finalScore, total);
}

/* عرض النتيجة ومراجعة الأخطاء */
function showResult(finalScore, total) {
  hideAllScreens();
  document.getElementById("result-screen").classList.remove("hidden");
  document.getElementById(
    "score-text"
  ).innerText = `درجتك: ${finalScore} من ${total}`;

  let badge = "🥉 برونزية";
  if (finalScore >= total * 0.8) badge = "🥇 ذهبية";
  else if (finalScore >= total * 0.5) badge = "🥈 فضية";
  document.getElementById("badge").innerText = badge;

  const wrongDiv = document.getElementById("review");
  wrongDiv.innerHTML = "";
  const wrongs = userAnswers.filter((a) => a.chosen !== a.correct);
  if (wrongs.length === 0) {
    wrongDiv.innerHTML = "<p>🎉 أحسنت! لا أخطاء.</p>";
  } else {
    wrongs.forEach((w) => {
      const block = document.createElement("div");
      block.className = "wrong-item";
      block.innerHTML = `
        <p><strong>السؤال:</strong> ${w.text}</p>
        <p><strong>إجابتك:</strong> ${
          typeof w.chosen === "number" ? w.options[w.chosen] : "لم يجب"
        }</p>
        <p><strong>الإجابة الصحيحة:</strong> ${w.options[w.correct]}</p>
      `;
      wrongDiv.appendChild(block);
    });
  }

  clearQuizState();
}

/* تنظيف حالة الاختبار */
function clearQuizState() {
  quizRunning = false;
  questions = [];
  currentQuestionIndex = 0;
  score = 0;
  userAnswers = [];
  clearInterval(timerInterval);
  timerInterval = null;
  remainingSeconds = 0;
}
/*========================================================================*/
async function updateUserMedals(finalScore, total) {
  let medal = "bronze";
  if (finalScore >= total * 0.8) medal = "gold";
  else if (finalScore >= total * 0.5) medal = "silver";

  const arr = await fetchBin(USERDATA_BIN_ID);
  const idx = arr.findIndex((d) => d.username === currentUser.username);
  if (idx >= 0) {
    if (!arr[idx].medals) {
      arr[idx].medals = { gold: 0, silver: 0, bronze: 0 };
    }
    arr[idx].medals[medal] += 1;
    await saveBin(USERDATA_BIN_ID, arr);
    currentUserData = arr[idx];
  } else {
    // لو المستخدم مش متسجل أصلاً
    const newUser = {
      username: currentUser.username,
      phone: "",
      birthdate: "",
      photo: "",

      medals: {
        gold: medal === "gold" ? 1 : 0,
        silver: medal === "silver" ? 1 : 0,
        bronze: medal === "bronze" ? 1 : 0
      }
    };
    arr.push(newUser);
    await saveBin(USERDATA_BIN_ID, arr);
    currentUserData = newUser;
  }
}

/* ================== فتح صفحة نتائجي ================== */
async function openMyResults() {
  hideAllScreens();
  document.getElementById("my-results-screen").classList.remove("hidden");
  await renderMyResultsTable();
}
async function renderMyResultsTable() {
  const tbody = document.querySelector("#myResultsTable tbody");
  tbody.innerHTML = "<tr><td colspan='2'>تحميل...</td></tr>";
  try {
    const all = await fetchBin(USERRESULTS_BIN_ID);
    const mine = (all || [])
      .filter((r) => r.username === currentUser.username)
      .sort((a, b) => new Date(b.date) - new Date(a.date));
    if (!mine.length) {
      tbody.innerHTML = "<tr><td colspan='2'>لا توجد نتائج حتى الآن</td></tr>";
      return;
    }
    tbody.innerHTML = "";
    mine.forEach((r) => {
      const tr = document.createElement("tr");
      const d = new Date(r.date);
      tr.innerHTML = `<td style="padding:8px;border:1px solid rgba(0,0,0,0.06)">${d.toLocaleString()}</td><td style="padding:8px;border:1px solid rgba(0,0,0,0.06)">${
        r.score
      } / ${r.total} (${r.stage})</td>`;
      tbody.appendChild(tr);
    });
  } catch (err) {
    trapError("renderMyResultsTable", err);
    tbody.innerHTML = "<tr><td colspan='2'>حدث خطأ أثناء جلب النتائج</td></tr>";
  }
}

/* ================== الرجوع للصفحة الرئيسية ================== */
function backToHome() {
  hideAllScreens();
  document.getElementById("user-home").classList.remove("hidden");
  // animate sidebar
  const sidebar = document.getElementById("main-sidebar");
  sidebar.classList.remove("slide-in");
  void sidebar.offsetWidth;
  sidebar.classList.add("slide-in");
  if (currentUser && currentUser.stage) loadStageInfo(currentUser.stage);

  // ✅ تحديث الميداليات بمجرد الرجوع
  renderBadges();
}

/* ================================   شاشة المتجر   ============================= */
function openShop() {
  hideAllScreens();
  document.getElementById("shop-screen").classList.remove("hidden");
}

// شراء عنصر
async function buyItem(item, price) {
  if ((currentUserData.coins || 0) < price) {
    return alert("❌ مفيش كوينز كفاية");
  }
  currentUserData.coins -= price;

  // نسجل العنصر عند المستخدم
  if (!currentUserData.items) currentUserData.items = [];
  currentUserData.items.push(item);

  // نحفظ في JSONBin
  const arr = await fetchBin(USERDATA_BIN_ID);
  const idx = arr.findIndex((d) => d.username === currentUser.username);
  if (idx >= 0) {
    arr[idx] = currentUserData;
    await saveBin(USERDATA_BIN_ID, arr);
  }

  updateSidebar();
  alert(`✅ اشتريت ${item} بنجاح!`);
}

function openShop() {
  hideAllScreens();
  document.getElementById("shop-screen").classList.remove("hidden");
}

async function buyItem(item, cost) {
  if ((currentUserData.coins || 0) < cost) {
    alert("❌ لا تملك ما يكفي من الكوينز!");
    return;
  }
  currentUserData.coins -= cost;
  alert(`✅ تم شراء ${item} بنجاح!`);
  updateSidebar();

  // حفظ في JSONBin
  const arr = await fetchBin(USERDATA_BIN_ID);
  const idx = arr.findIndex((d) => d.username === currentUser.username);
  if (idx >= 0) {
    arr[idx].coins = currentUserData.coins;
    await saveBin(USERDATA_BIN_ID, arr);
  }
}

/* ================== تسجيل خروج ================== */
function logout() {
  currentUser = null;
  currentUserData = null;
  hideAllScreens();

  // دايمًا يرجع لتسجيل الدخول
  document.getElementById("auth-screen").classList.remove("hidden");
}

/* ================== init (setup avatar pickers) ================== */
document.addEventListener("DOMContentLoaded", () => {
  setupAvatarPickers();
  // animate initial auth box
  animateElementOnce(document.getElementById("auth-box"), "animate-in");
});
/* ================== المشرف الفرعى ================== */

async function enterSubAdmin() {
  // إظهار الشاشة
  hideAllScreens();
  document.getElementById("subadmin-home").classList.remove("hidden");
  document.getElementById("subadmin-stage").innerText =
    currentUser.stage || "غير محددة";
  // تحميل الإعدادات / المستخدمين / النتائج للمرحلة
  await loadStageConfig(currentUser.stage);
  await renderSubAdminUsers();
  await renderStageResults();
}

//-------دوال إعدادات المرحلة (load / save)-------------------//

async function loadStageConfig(stage) {
  try {
    const configs = await fetchBin(ADMIN_CONFIG_BIN_ID);
    const cfg = configs.find((c) => c.stage === stage) || {};
    document.getElementById("cfg-attempts").value = cfg.attempts || 0;
    document.getElementById("cfg-start").value = cfg.start
      ? cfg.start.slice(0, 16)
      : "";
    document.getElementById("cfg-end").value = cfg.end
      ? cfg.end.slice(0, 16)
      : "";
    document.getElementById("cfg-timer").value = cfg.timerOverride || "";
  } catch (e) {
    trapError("loadStageConfig", e);
  }
}

async function saveStageConfig() {
  try {
    const stage = currentUser.stage;
    const configs = await fetchBin(ADMIN_CONFIG_BIN_ID);
    const idx = configs.findIndex((c) => c.stage === stage);
    const cfg = {
      stage,
      attempts: Number(document.getElementById("cfg-attempts").value || 0),
      start: document.getElementById("cfg-start").value
        ? new Date(document.getElementById("cfg-start").value).toISOString()
        : null,
      end: document.getElementById("cfg-end").value
        ? new Date(document.getElementById("cfg-end").value).toISOString()
        : null,
      timerOverride: Number(document.getElementById("cfg-timer").value) || null
    };
    if (idx >= 0) configs[idx] = cfg;
    else configs.push(cfg);
    await saveBin(ADMIN_CONFIG_BIN_ID, configs);
    alert("✅ تم حفظ إعدادات المرحلة");
  } catch (e) {
    trapError("saveStageConfig", e);
  }
}

//----------------دوال عرض واختيار المستخدمين وحذفهم (نفس المرحلة فقط)--
async function renderSubAdminUsers() {
  const container = document.getElementById("subadmin-users");
  container.innerHTML = "<h3>مستخدمو هذه المرحلة</h3><div>تحميل...</div>";
  try {
    const allUsers = await fetchBin(USERS_BIN_ID);
    const userDataArr = await fetchBin(USERDATA_BIN_ID);
    const stageUsers = allUsers.filter(
      (u) => u.stage === currentUser.stage && u.role === "user"
    );
    if (!stageUsers.length) {
      container.innerHTML =
        "<h3>مستخدمو هذه المرحلة</h3><p>لا يوجد مستخدمين في هذه المرحلة.</p>";
      return;
    }
    const list = document.createElement("div");
    stageUsers.forEach((u) => {
      const ud = userDataArr.find((d) => d.username === u.username) || {};
      const row = document.createElement("div");
      row.className = "user-row";
      row.innerHTML = `
        <div><strong>${u.username}</strong> — 💰 ${ud.coins || 0} — ${
        ud.phone || ""
      }</div>
        <div>
          <button onclick="viewUserDetails('${u.username}')">عرض</button>
          <button onclick="subadminDeleteUser('${u.username}')">حذف</button>
        </div>
      `;
      list.appendChild(row);
    });
    container.innerHTML = "<h3>مستخدمو هذه المرحلة</h3>";
    container.appendChild(list);
  } catch (e) {
    trapError("renderSubAdminUsers", e);
    container.innerHTML = "<p>حدث خطأ أثناء جلب المستخدمين</p>";
  }
}

async function subadminDeleteUser(username) {
  if (!confirm(`هل أنت متأكد أن تحذف المستخدم ${username} ؟`)) return;
  try {
    // حذف من USERS
    const users = await fetchBin(USERS_BIN_ID);
    const i = users.findIndex((u) => u.username === username);
    if (i >= 0) {
      users.splice(i, 1);
      await saveBin(USERS_BIN_ID, users);
    }
    // حذف من USERDATA
    const ud = await fetchBin(USERDATA_BIN_ID);
    const j = ud.findIndex((d) => d.username === username);
    if (j >= 0) {
      ud.splice(j, 1);
      await saveBin(USERDATA_BIN_ID, ud);
    }
    // حذف نتائج
    const results = await fetchBin(USERRESULTS_BIN_ID);
    const filtered = results.filter((r) => r.username !== username);
    await saveBin(USERRESULTS_BIN_ID, filtered);

    alert("✅ تم الحذف");
    renderSubAdminUsers();
  } catch (e) {
    trapError("subadminDeleteUser", e);
    alert("حدث خطأ أثناء الحذف");
  }
}

//------رفع ملف الأسئلة ومعالجته (JSON و TXT مثالياً — docx/pdf اختياري)-
async function uploadQuestions() {
  const f = document.getElementById("questions-file").files[0];
  const log = document.getElementById("upload-log");
  if (!f) return alert("اختر ملفاً");
  log.innerText = "⏳ جارٍ المعالجة...";

  const ext = f.name.split(".").pop().toLowerCase();
  try {
    let questions = [];
    if (ext === "json") {
      const txt = await f.text();
      const parsed = JSON.parse(txt);
      // توقع مصفوفة أسئلة أو كائن {questions: [...]}
      questions = Array.isArray(parsed) ? parsed : parsed.questions || [];
    } else {
      // نص عادي أو docx/pdf بعد تحويلهم لنص
      const text = await f.text(); // for .txt and most small docx/pdf you'll need specialized libraries
      questions = parseTextQuestions(text);
    }

    if (!questions || !questions.length) {
      log.innerText = "❌ لم يتم العثور على أسئلة صالحة في الملف";
      return;
    }
    // الآن نخزنها في bin الخاص بالمرحلة
    const meta = STAGES[currentUser.stage];
    if (!meta || !meta.questions)
      return alert("المرحلة غير معرفة أو لا تحتوي على Bin للأسئلة");

    const existing = await fetchBin(meta.questions);
    // اختر: append أو replace — هنا سنعمل append
    const merged = existing.concat(questions);
    await saveBin(meta.questions, merged);
    log.innerText = `✅ تم إضافة ${questions.length} سؤالاً إلى مرحلتك`;
  } catch (e) {
    trapError("uploadQuestions", e);
    log.innerText = "❌ حدث خطأ أثناء المعالجة: " + (e.message || e);
  }
}

/* بسيط: parser لملف نصي يعتمد على تنسيق:
Q: السؤال
A) إجابة 1
B) إجابة 2
C) إجابة 3
D) إجابة 4
Answer: B
*/
function parseTextQuestions(text) {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  const out = [];
  for (const bl of blocks) {
    const lines = bl
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) continue;
    const qline = lines[0].replace(/^Q[:\.\s-]*/i, "").trim();
    const opts = [];
    let answerIndex = 0;
    for (let i = 1; i < lines.length; i++) {
      const mOpt = lines[i].match(/^[A-D]\)?\s*(.+)/i);
      if (mOpt) opts.push(mOpt[1].trim());
      const mAns = lines[i].match(/^(Answer|ANS|الإجابة)[:\s-]*(.+)/i);
      if (mAns) {
        const a = mAns[2].trim();
        const idx = ["A", "B", "C", "D"].indexOf(a.toUpperCase());
        if (idx >= 0) answerIndex = idx;
      }
    }
    if (opts.length)
      out.push({ text: qline, options: opts, answer: answerIndex });
  }
  return out;
}

//--عرض نتائج المرحلة و export (CSV / PDF / Word بسيط)----
async function renderStageResults() {
  const container = document.getElementById("subadmin-results");
  container.innerHTML = "<h3>نتائج المرحلة (تحميل...)</h3>";
  try {
    const all = await fetchBin(USERRESULTS_BIN_ID);
    const stageResults = (all || [])
      .filter((r) => r.stage === currentUser.stage)
      .sort((a, b) => b.score / b.total - a.score / a.total); // ترتيب من الأعلى للأقل
    if (!stageResults.length) {
      container.innerHTML = "<p>لا توجد نتائج</p>";
      return;
    }

    // جدول مبسّط
    let html = `<h3>نتائج ${currentUser.stage}</h3>
      <button onclick="exportStageCSV()">⬇️ تنزيل CSV</button>
      <button onclick="exportStagePDF()">⬇️ تنزيل PDF</button>
      <div style="margin-top:10px">`;
    stageResults.forEach((r) => {
      html += `<div class="result-row"><div><strong>${r.username}</strong> — ${
        r.score
      }/${r.total} — ${new Date(r.date).toLocaleString()}</div></div>`;
    });
    html += `</div>`;
    container.innerHTML = html;
  } catch (e) {
    trapError("renderStageResults", e);
    container.innerHTML = "<p>حدث خطأ أثناء جلب النتائج</p>";
  }
}

async function exportStageCSV() {
  const all = await fetchBin(USERRESULTS_BIN_ID);
  const stageResults = (all || [])
    .filter((r) => r.stage === currentUser.stage)
    .sort((a, b) => b.score / b.total - a.score / a.total);
  const rows = [["username", "score", "total", "date"]];
  stageResults.forEach((r) =>
    rows.push([r.username, r.score, r.total, r.date])
  );
  const csv = rows
    .map((r) =>
      r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${currentUser.stage}_results.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

async function exportStagePDF() {
  const all = await fetchBin(USERRESULTS_BIN_ID);
  const stageResults = (all || [])
    .filter((r) => r.stage === currentUser.stage)
    .sort((a, b) => b.score / b.total - a.score / a.total);
  if (!stageResults.length) return alert("لا توجد نتائج للتصدير");
  // simple PDF using jsPDF
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  doc.setFontSize(14);
  doc.text(`نتائج ${currentUser.stage}`, 10, 12);
  doc.setFontSize(11);
  let y = 22;
  stageResults.forEach((r, i) => {
    doc.text(
      `${i + 1}. ${r.username} — ${r.score}/${r.total} — ${new Date(
        r.date
      ).toLocaleString()}`,
      10,
      y
    );
    y += 8;
    if (y > 280) {
      doc.addPage();
      y = 20;
    }
  });
  doc.save(`${currentUser.stage}_results.pdf`);
}