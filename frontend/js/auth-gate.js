(function () {
    "use strict";

    const auth = window.metroPulseFirebaseAuth;
    const shell = document.querySelector(".app-shell");

    if (!auth || !shell) {
        console.error("Firebase or MetroPulse application is unavailable.");
        return;
    }

    const style = document.createElement("style");
    style.textContent = `
        #mp-auth-gate {
            position: fixed;
            inset: 0;
            z-index: 99999;
            display: grid;
            place-items: center;
            padding: 20px;
            background: linear-gradient(135deg,#0f172a,#1e1b4b,#312e81);
            overflow-y: auto;
        }
        #mp-auth-gate[hidden] { display:none; }
        #mp-auth-gate .mp-card {
            width: min(100%,430px);
            padding: 32px;
            border-radius: 22px;
            background: white;
            color: #172033;
            box-shadow: 0 25px 80px #0005;
        }
        #mp-auth-gate h1 { margin:0 0 8px; }
        #mp-auth-gate p { color:#64748b; }
        #mp-auth-gate input {
            width:100%; box-sizing:border-box; padding:13px;
            margin:7px 0 14px; border:1px solid #cbd5e1;
            border-radius:9px; font-size:15px;
        }
        #mp-auth-gate button {
            width:100%; padding:13px; margin:6px 0;
            border:0; border-radius:9px; cursor:pointer;
            font-weight:600; font-size:15px;
        }
        #mp-auth-gate .mp-primary { background:#6d28d9;color:white; }
        #mp-auth-gate .mp-secondary { background:#eef2ff;color:#312e81; }
        #mp-auth-gate .mp-switch {
            background:transparent;color:#6d28d9;
            text-decoration:underline;
        }
        #mp-auth-message { min-height:24px;color:#b91c1c!important; }
        #mp-auth-gate .mp-divider { text-align:center;margin:14px 0; }
        #mp-auth-gate label { font-weight:600;font-size:14px; }
        #mp-auth-gate .mp-small { font-size:12px; }
    `;
    document.head.appendChild(style);

    shell.style.display = "none";

    const gate = document.createElement("section");
    gate.id = "mp-auth-gate";
    gate.innerHTML = `
      <div class="mp-card">
        <h1>MetroPulse</h1>
        <p>Smart Public Transit System · Bengaluru</p>
        <div id="mp-login">
          <h2>Welcome back</h2>
          <label>Email</label>
          <input id="mp-email" type="email" autocomplete="email" placeholder="Enter email">
          <label>Password</label>
          <input id="mp-password" type="password" autocomplete="current-password" placeholder="Enter password">
          <button class="mp-primary" id="mp-email-login">Login</button>
          <button class="mp-secondary" id="mp-google">Continue with Google</button>
          <div class="mp-divider">OR PHONE OTP</div>
          <label>Phone number with country code</label>
          <input id="mp-phone" type="tel" placeholder="+919876543210">
          <div id="mp-recaptcha"></div>
          <button class="mp-secondary" id="mp-send-otp">Send OTP</button>
          <input id="mp-otp" inputmode="numeric" autocomplete="one-time-code" placeholder="Enter SMS verification code">
          <button class="mp-primary" id="mp-verify-otp">Verify OTP</button>
          <button class="mp-switch" id="mp-show-register">Create a new account</button>
        </div>
        <div id="mp-register" hidden>
          <h2>Create account</h2>
          <label>Full name</label>
          <input id="mp-name" autocomplete="name" placeholder="Your name">
          <label>Email</label>
          <input id="mp-reg-email" type="email" autocomplete="email" placeholder="Your email">
          <label>Password (minimum 8 characters)</label>
          <input id="mp-reg-password" type="password" autocomplete="new-password" placeholder="Create password">
          <button class="mp-primary" id="mp-email-register">Register</button>
          <button class="mp-switch" id="mp-show-login">Back to login</button>
        </div>
        <p id="mp-auth-message" role="status" aria-live="polite"></p>
        <p class="mp-small">Vehicle tracking, arrival times, analytics and tickets may contain demonstration data.</p>
      </div>
    `;
    document.body.appendChild(gate);

    const $ = id => document.getElementById(id);
    let confirmation = null;
    let recaptcha = null;

    function message(value) {
        $("mp-auth-message").textContent = value;
    }

    function showRegister(show) {
        $("mp-login").hidden = show;
        $("mp-register").hidden = !show;
        message("");
    }

    $("mp-show-register").onclick = () => showRegister(true);
    $("mp-show-login").onclick = () => showRegister(false);

    $("mp-email-login").onclick = async () => {
        try {
            message("Signing in...");
            await auth.signInWithEmailAndPassword(
                $("mp-email").value.trim(),
                $("mp-password").value
            );
        } catch (error) {
            message(error.message);
        }
    };

    $("mp-email-register").onclick = async () => {
        try {
            const name = $("mp-name").value.trim();
            const email = $("mp-reg-email").value.trim();
            const password = $("mp-reg-password").value;
            if (name.length < 2) throw new Error("Enter your full name.");
            if (password.length < 8) throw new Error("Password must have at least 8 characters.");
            message("Creating account...");
            const result = await auth.createUserWithEmailAndPassword(email, password);
            await result.user.updateProfile({ displayName: name });
        } catch (error) {
            message(error.message);
        }
    };

    $("mp-google").onclick = async () => {
        try {
            message("Opening Google sign-in...");
            await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
        } catch (error) {
            message(error.message);
        }
    };

    $("mp-send-otp").onclick = async () => {
        try {
            const phone = $("mp-phone").value.trim();
            if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
                throw new Error("Enter a valid number with country code.");
            }
            if (!recaptcha) {
                recaptcha = new firebase.auth.RecaptchaVerifier("mp-recaptcha", {
                    size: "normal"
                });
                await recaptcha.render();
            }
            message("Sending OTP...");
            confirmation = await auth.signInWithPhoneNumber(phone, recaptcha);
            message("OTP sent. Check your phone.");
        } catch (error) {
            message(error.message);
            if (recaptcha) {
                try { await recaptcha.clear(); } catch (_) {}
                recaptcha = null;
            }
        }
    };

    $("mp-verify-otp").onclick = async () => {
        try {
            if (!confirmation) throw new Error("Request an OTP first.");
            const code = $("mp-otp").value.trim();
            if (!/^\d{6}$/.test(code)) throw new Error("Enter the six-digit OTP.");
            message("Verifying OTP...");
            await confirmation.confirm(code);
        } catch (error) {
            message(error.message);
        }
    };

    auth.onAuthStateChanged(async user => {
        if (user) {
            try {
                await user.getIdToken(true);
                gate.hidden = true;
                shell.style.display = "";
                const name = user.displayName || user.email || user.phoneNumber || "Passenger";
                const userLabel = $("auth-user-name");
                if (userLabel) userLabel.textContent = name;
                if ($("login-open-btn")) $("login-open-btn").hidden = true;
                if ($("register-open-btn")) $("register-open-btn").hidden = true;
                if ($("logout-btn")) $("logout-btn").hidden = false;
                if ($("profile-open-btn")) $("profile-open-btn").hidden = false;
                window.dispatchEvent(new Event("metropulse-authenticated"));
            } catch (error) {
                message("Unable to verify session. Please sign in again.");
                await auth.signOut();
            }
        } else {
            shell.style.display = "none";
            gate.hidden = false;
            if ($("logout-btn")) $("logout-btn").hidden = true;
        }
    });

    const logout = $("logout-btn");
    if (logout) {
        logout.addEventListener("click", async event => {
            event.preventDefault();
            try {
                await auth.signOut();
            } catch (error) {
                alert("Unable to log out: " + error.message);
            }
        }, true);
    }
})();
