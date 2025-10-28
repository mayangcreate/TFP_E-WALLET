import { supabase } from './supabase.js';

let currentUser = null;
let userProfile = null;
let videoStream = null; // To store the camera stream

// --- PWA SERVICE WORKER REGISTRATION ---
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then(registration => {
        console.log('ServiceWorker registration successful with scope: ', registration.scope);
      })
      .catch(err => {
        console.log('ServiceWorker registration failed: ', err);
      });
  });
}

// --- UTILITY FUNCTIONS ---

/**
 * Gets the current user session.
 * Redirects to login if no user is found and page is protected.
 */
async function checkUser(protectedPage = true) {
  const { data: { session } } = await supabase.auth.getSession();
  const path = window.location.pathname;

  if (session) {
    currentUser = session.user;
    
    // Fetch profile
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', currentUser.id)
      .single();
      
    if (data) {
      userProfile = data;
    }
    
    // If user is on login page, redirect to dashboard
    if (path.endsWith('/') || path.endsWith('index.html')) {
      window.location.href = 'dashboard.html';
    }
  } else {
    currentUser = null;
    userProfile = null;
    // If user is on a protected page, redirect to login
    if (protectedPage && !path.endsWith('/') && !path.endsWith('index.html')) {
      window.location.href = 'index.html';
    }
  }
}

/**
 * Handles user logout.
 */
async function handleLogout() {
  stopCamera(); // Stop any active camera stream
  await supabase.auth.signOut();
  window.location.href = 'index.html';
}

/**
 * Handles Google Sign-In.
 */
async function handleGoogleLogin() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
  });
  if (error) {
    console.error('Error with Google login:', error);
    showMessage('login-error', error.message);
  }
}

/**
 * Displays a message in a specified element.
 */
function showMessage(elementId, message, isError = true) {
  const el = document.getElementById(elementId);
  if (el) {
    el.textContent = message;
    el.classList.remove('hidden');
    el.className = isError ? 'message error' : 'message success';
  }
}

/**
 * Stops any active video stream.
 */
function stopCamera() {
  if (videoStream) {
    videoStream.getTracks().forEach(track => track.stop());
    videoStream = null;
    console.log("Camera stream stopped.");
  }
}

// --- PAGE-SPECIFIC LOGIC ---

/**
 * Logic for Login Page (index.html)
 */
function loadLoginPage() {
  const googleLoginBtn = document.getElementById('google-login-btn');
  if (googleLoginBtn) {
    googleLoginBtn.addEventListener('click', handleGoogleLogin);
  }
}

/**
 * Logic for Dashboard (dashboard.html)
 */
async function loadDashboard() {
  const balanceAmount = document.getElementById('balance-amount');
  const logoutBtn = document.getElementById('logout-btn');
  
  if (logoutBtn) {
    logoutBtn.addEventListener('click', handleLogout);
  }

  // Fetch wallet balance
  const { data, error } = await supabase
    .from('wallets')
    .select('balance')
    .eq('user_id', currentUser.id)
    .single();

  if (error) {
    console.error('Error fetching balance:', error);
    balanceAmount.textContent = 'Error';
  } else if (data) {
    balanceAmount.textContent = `₱${parseFloat(data.balance).toFixed(2)}`;
  }
}

/**
 * Logic for Receive Page (receive.html)
 */
function loadReceivePage() {
  const qrContainer = document.getElementById('receive-qr-code');
  const emailDisplay = document.getElementById('user-email-display');
  
  if (currentUser && qrContainer) {
    const userEmail = currentUser.email;
    emailDisplay.textContent = userEmail;
    
    // Generate QR code with the user's email
    qrContainer.innerHTML = ''; // Clear previous
    new QRCode(qrContainer, {
      text: userEmail, // Payload is the user's email
      width: 256,
      height: 256,
      colorDark: "#000000",
      colorLight: "#ffffff",
    });
  }
}

/**
 * Logic for Send Page (send.html)
 */
function loadSendPage() {
  const sendForm = document.getElementById('send-money-form');
  const scanBtn = document.getElementById('scan-recipient-btn');
  const stopScanBtn = document.getElementById('stop-scan-btn');
  const scannerContainer = document.getElementById('send-scanner-container');
  const videoEl = document.getElementById('send-scanner-video');
  const canvasEl = document.getElementById('send-scanner-canvas');
  const recipientEmailInput = document.getElementById('recipient-email');

  // Handle "Scan" button
  scanBtn.addEventListener('click', () => {
    scannerContainer.classList.remove('hidden');
    scanBtn.classList.add('hidden');
    startScanner(videoEl, canvasEl, (decodedEmail) => {
      // QR code found!
      recipientEmailInput.value = decodedEmail;
      stopCamera();
      scannerContainer.classList.add('hidden');
      scanBtn.classList.remove('hidden');
    });
  });
  
  // Handle "Cancel Scan" button
  stopScanBtn.addEventListener('click', () => {
    stopCamera();
    scannerContainer.classList.add('hidden');
    scanBtn.classList.remove('hidden');
  });

  // Handle form submission
  sendForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const recipientEmail = recipientEmailInput.value;
    const amount = parseFloat(document.getElementById('send-amount').value);
    
    if (amount <= 0 || !recipientEmail) {
      showMessage('send-message', 'Invalid amount or email.', true);
      return;
    }
    
    if (recipientEmail === currentUser.email) {
      showMessage('send-message', 'You cannot send money to yourself.', true);
      return;
    }
    
    // Call the Supabase RPC function 'transfer_funds'
    const { data, error } = await supabase.rpc('transfer_funds', {
      sender_id_input: currentUser.id,
      receiver_email_input: recipientEmail,
      amount_input: amount
    });
    
    if (error) {
      console.error('Transfer error:', error);
      showMessage('send-message', `Error: ${error.message}`, true);
    } else if (data.startsWith('Error:')) {
      // This is a custom error from our plpgsql function
      showMessage('send-message', data, true);
    } else {
      // Success
      showMessage('send-message', 'Transfer successful!', false);
      sendForm.reset();
      // Redirect after 2 seconds
      setTimeout(() => {
        window.location.href = 'dashboard.html';
      }, 2000);
    }
  });
}

/**
 * Logic for Pay Page (pay.html)
 */
function loadPayPage() {
  const videoEl = document.getElementById('scanner-video');
  const canvasEl = document.getElementById('scanner-canvas');
  const scanMessage = document.getElementById('scan-message');
  
  // Start the payment scanner immediately
  startScanner(videoEl, canvasEl, async (decodedTxId) => {
    // QR code found!
    // This is the Transaction ID from the e-commerce site
    console.log('Scanned Transaction ID:', decodedTxId);
    
    // Stop the camera
    stopCamera();
    scanMessage.textContent = 'Processing payment...';
    scanMessage.className = '';
    
    // Call the Supabase RPC function 'process_online_payment'
    const { data, error } = await supabase.rpc('process_online_payment', {
      transaction_id_input: decodedTxId,
      scanner_user_id_input: currentUser.id
    });
    
    if (error) {
      console.error('Payment RPC error:', error);
      scanMessage.textContent = `Error: ${error.message}`;
      scanMessage.className = 'error';
    } else if (data.startsWith('Error:')) {
      // Custom error from our function
      scanMessage.textContent = data;
      scanMessage.className = 'error';
    } else {
      // Success!
      scanMessage.textContent = 'Payment Successful!';
      scanMessage.className = 'success';
      
      // Redirect to dashboard after 2 seconds
      setTimeout(() => {
        window.location.href = 'dashboard.html';
      }, 2000);
    }
  });
}

/**
 * Reusable scanner function
 * @param {HTMLVideoElement} videoEl - The video element to stream to.
 * @param {HTMLCanvasElement} canvasEl - The canvas element for jsQR.
 * @param {function} onQrFound - Callback function when a QR is decoded.
 */
function startScanner(videoEl, canvasEl, onQrFound) {
  // Check for existing stream and stop it
  stopCamera();

  const canvas = canvasEl.getContext('2d', { willReadFrequently: true });
  const scanMessage = document.getElementById('scan-message') || {}; // Get message el if it exists
  
  navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
    .then(function(stream) {
      videoStream = stream; // Store the stream
      videoEl.srcObject = stream;
      videoEl.setAttribute("playsinline", true); // Required for iOS
      videoEl.play();
      requestAnimationFrame(tick);
    })
    .catch(function(err) {
      console.error("Error accessing camera: ", err);
      scanMessage.textContent = "Error: Could not access camera.";
      scanMessage.className = 'error';
    });

  function tick() {
    if (videoEl.readyState === videoEl.HAVE_ENOUGH_DATA) {
      canvasEl.height = videoEl.videoHeight;
      canvasEl.width = videoEl.videoWidth;
      canvas.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
      
      const imageData = canvas.getImageData(0, 0, canvasEl.width, canvasEl.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: "dontInvert",
      });

      if (code) {
        // QR code found!
        onQrFound(code.data);
        return; // Stop the loop
      }
    }
    
    // Continue loop if stream is active
    if (videoStream) {
      requestAnimationFrame(tick);
    }
  }
}

// --- ROUTER ---
// Simple "router" to run code based on the current page
document.addEventListener('DOMContentLoaded', async () => {
  const path = window.location.pathname;

  // Check user status. This also handles redirects.
  await checkUser();

  // Page-specific logic
  if (path.endsWith('/') || path.endsWith('index.html')) {
    loadLoginPage();
  } else if (path.endsWith('dashboard.html')) {
    loadDashboard();
  } else if (path.endsWith('receive.html')) {
    loadReceivePage();
  } else if (path.endsWith('send.html')) {
    loadSendPage();
  } else if (path.endsWith('pay.html')) {
    loadPayPage();
  }

  // Add a generic back-button handler to stop camera
  document.querySelectorAll('.header-back').forEach(btn => {
    btn.addEventListener('click', (e) => {
      // Check if we are leaving a page with an active camera
      if (path.endsWith('send.html') || path.endsWith('pay.html')) {
        stopCamera();
      }
    });
  });
  
  // Make sure camera stops if user navigates away
  window.addEventListener('pagehide', stopCamera);
});