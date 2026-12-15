// Generic popup component to replace browser alert/confirm dialogs

(function() {
  'use strict';

  let popupContainer = null;
  let currentResolve = null;

  // Initialize popup container
  function initPopup() {
    if (popupContainer) return;

    // A daisyUI modal. It stays above preferences (10000) and below the edit dialogs (10002).
    popupContainer = document.createElement('div');
    popupContainer.id = 'popup-container';
    popupContainer.className = 'd-modal z-[10001] backdrop-blur-[2px]';
    popupContainer.innerHTML = `
      <div class="d-modal-box flex max-h-[80vh] max-w-lg flex-col p-0" id="popup-dialog" role="dialog" aria-modal="true" aria-labelledby="popup-title">
        <div class="flex items-center justify-between border-b border-line px-5 py-4">
          <h3 class="text-lg font-semibold" id="popup-title"></h3>
          <button type="button" class="d-btn d-btn-sm d-btn-circle d-btn-ghost text-xl text-muted" id="popup-close" aria-label="Close">&times;</button>
        </div>
        <div class="flex-1 overflow-y-auto p-5">
          <div class="leading-normal break-words whitespace-pre-wrap" id="popup-message"></div>
        </div>
        <div class="d-modal-action mt-0 border-t border-line px-5 py-4" id="popup-footer">
          <button type="button" class="d-btn d-btn-sm" id="popup-cancel" style="display: none;">Cancel</button>
          <button type="button" class="d-btn d-btn-sm d-btn-primary" id="popup-ok">OK</button>
        </div>
      </div>
      <div class="d-modal-backdrop" id="popup-overlay"></div>
    `;
    document.body.appendChild(popupContainer);

    // Setup event listeners
    const overlay = document.getElementById('popup-overlay');
    const closeBtn = document.getElementById('popup-close');
    const cancelBtn = document.getElementById('popup-cancel');
    const okBtn = document.getElementById('popup-ok');

    function closePopup(result) {
      if (popupContainer) {
        popupContainer.classList.remove('show', 'd-modal-open');
      }
      if (currentResolve) {
        currentResolve(result);
        currentResolve = null;
      }
    }

    overlay.addEventListener('click', () => closePopup(false));
    closeBtn.addEventListener('click', () => closePopup(false));
    cancelBtn.addEventListener('click', () => closePopup(false));
    okBtn.addEventListener('click', () => closePopup(true));
  }

  window.closePopupIfOpen = function() {
    initPopup();
    const pc = document.getElementById('popup-container');
    if (!pc || !pc.classList.contains('show')) return false;
    const ov = document.getElementById('popup-overlay');
    if (ov) ov.click();
    return true;
  };

  // Show alert popup
  window.popup = {
    alert: function(message, title = 'Alert') {
      return new Promise((resolve) => {
        initPopup();
        currentResolve = resolve;

        const titleEl = document.getElementById('popup-title');
        const messageEl = document.getElementById('popup-message');
        const cancelBtn = document.getElementById('popup-cancel');
        const okBtn = document.getElementById('popup-ok');

        titleEl.textContent = title;
        messageEl.textContent = message;
        cancelBtn.style.display = 'none';
        okBtn.textContent = 'OK';

        popupContainer.classList.add('show', 'd-modal-open');
        okBtn.focus();

        // Focus trap
        const focusableElements = popupContainer.querySelectorAll('button');
        const firstFocusable = focusableElements[0];
        const lastFocusable = focusableElements[focusableElements.length - 1];

        function trapFocus(e) {
          if (e.key !== 'Tab') return;
          if (e.shiftKey) {
            if (document.activeElement === firstFocusable) {
              e.preventDefault();
              lastFocusable.focus();
            }
          } else {
            if (document.activeElement === lastFocusable) {
              e.preventDefault();
              firstFocusable.focus();
            }
          }
        }

        popupContainer.addEventListener('keydown', trapFocus);
        currentResolve = function(result) {
          popupContainer.removeEventListener('keydown', trapFocus);
          popupContainer.classList.remove('show', 'd-modal-open');
          resolve(result);
        };
      });
    },

    confirm: function(message, title = 'Confirm') {
      return new Promise((resolve) => {
        initPopup();
        currentResolve = resolve;

        const titleEl = document.getElementById('popup-title');
        const messageEl = document.getElementById('popup-message');
        const cancelBtn = document.getElementById('popup-cancel');
        const okBtn = document.getElementById('popup-ok');

        titleEl.textContent = title;
        messageEl.textContent = message;
        cancelBtn.style.display = '';
        okBtn.textContent = 'OK';

        popupContainer.classList.add('show', 'd-modal-open');
        cancelBtn.focus();

        // Focus trap
        const focusableElements = popupContainer.querySelectorAll('button');
        const firstFocusable = focusableElements[0];
        const lastFocusable = focusableElements[focusableElements.length - 1];

        function trapFocus(e) {
          if (e.key !== 'Tab') return;
          if (e.shiftKey) {
            if (document.activeElement === firstFocusable) {
              e.preventDefault();
              lastFocusable.focus();
            }
          } else {
            if (document.activeElement === lastFocusable) {
              e.preventDefault();
              firstFocusable.focus();
            }
          }
        }

        popupContainer.addEventListener('keydown', trapFocus);
        currentResolve = function(result) {
          popupContainer.removeEventListener('keydown', trapFocus);
          popupContainer.classList.remove('show', 'd-modal-open');
          resolve(result);
        };
      });
    }
  };
})();
