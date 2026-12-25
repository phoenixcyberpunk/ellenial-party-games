/*! ellenial-help.js · shared Ellenial pattern · AGPL-3.0 · no dependencies, no tracking
 *
 * The "?" at the right end of row 2 in every Ellenial app (8 Nov 2026; moved beside ☰ 15 Dec 2026): help is
 * there when someone asks for it, never pushed. Tapping "?" opens "How it works" in a few steps,
 * as a sheet from the bottom on phones and a centred card on wider screens. Nothing pops up on
 * its own and nothing is remembered about who opened it.
 *
 * THE ORIGINAL of this file lives in the ellenial repo (site/). Change it there, then copy it
 * unchanged into every app. ops/check-shared-copies.mjs in that repo tells when a copy differs.
 *
 * HOW TO USE IN ANOTHER ELLENIAL APP
 * 1. Copy ellenial-help.js and ellenial-help.css into the app, unchanged.
 * 2. Load the stylesheet after the app's own (it reads the app's colour variables:
 *    --surface, --ground, --ink, --muted, --accent, --on-accent, --peri, --on-peri, --line, --display),
 *    and the script before the app's script (defer is fine).
 * 3. Put the button last in the header's row 2 (see ellenial-settings.js):
 *      EllenialHelp.button({ label: 'How it works', onclick: function () { EllenialHelp.open(HELP) } })
 *    where HELP = { title, lead, image, steps: [{ title, text }], note, more, done, close }.
 *    `more` is optional: { label, onclick } adds a link under the note for apps with a longer page
 *    (Poll's privacy page, for example). The sheet closes before onclick runs.
 *    `image` is optional (a drawing of Ellen's, e.g. the app's own icon drawing, shown without alt text
 *    because it only decorates). Keep steps to three; plain words, first person where it fits.
 * 4. Test: the sheet must open, close with "Got it", the ✕, Esc or a tap outside, and give the
 *    focus back to the "?" button.
 *
 * Uses the browser's own <dialog> (focus stays inside, Esc closes, screen readers announce it).
 */
(function () {
  'use strict';

  const DRAWING_SIZE = 76;
  // A fixed drawing of ours, never text from outside, so innerHTML is safe here.
  const CLOSE_ICON =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  /* ---------- small building blocks ---------- */

  function makeElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  }

  function makeButton(className, text) {
    const button = makeElement('button', className, text);
    button.type = 'button';
    return button;
  }

  /* ---------- the "?" button ---------- */

  function button(options) {
    options = options || {};
    const helpButton = makeButton('eh-q', '?');
    helpButton.setAttribute('aria-label', options.label || 'How it works');
    helpButton.setAttribute('aria-haspopup', 'dialog');
    if (options.id) helpButton.id = options.id;
    if (options.onclick) helpButton.addEventListener('click', options.onclick);
    return helpButton;
  }

  /* ---------- the parts of the sheet ---------- */

  function makeHead(help, titleId, closeButton) {
    const head = makeElement('div', 'eh-head');
    if (help.image) {
      const drawing = makeElement('img', 'eh-img');
      drawing.src = help.image;
      // Empty on purpose: the drawing only decorates, so screen readers skip it.
      drawing.alt = '';
      drawing.width = DRAWING_SIZE;
      drawing.height = DRAWING_SIZE;
      head.appendChild(drawing);
    }

    const words = makeElement('div', 'eh-words');
    const title = makeElement('h2', 'eh-title', help.title || 'How it works');
    title.id = titleId;
    words.appendChild(title);
    if (help.lead) words.appendChild(makeElement('p', 'eh-lead', help.lead));
    head.appendChild(words);

    head.appendChild(closeButton);
    return head;
  }

  function makeStepList(steps) {
    const list = makeElement('ol', 'eh-steps');
    steps.forEach(function (step, position) {
      const item = makeElement('li');
      item.appendChild(makeElement('span', 'eh-n', String(position + 1)));
      const body = makeElement('span', 'eh-body');
      body.appendChild(makeElement('strong', null, step.title));
      if (step.text) body.appendChild(makeElement('span', null, step.text));
      item.appendChild(body);
      list.appendChild(item);
    });
    return list;
  }

  /* ---------- the "How it works" sheet ---------- */

  function open(help) {
    help = help || {};
    // Remember what had the focus (the "?" button), so it can get the focus back on close.
    const opener = document.activeElement;

    const sheet = makeElement('dialog', 'eh-sheet');
    const titleId = 'eh-title-' + Math.random().toString(36).slice(2, 8);
    sheet.setAttribute('aria-labelledby', titleId);

    const closeButton = makeButton('eh-x');
    closeButton.setAttribute('aria-label', help.close || 'Close');
    closeButton.innerHTML = CLOSE_ICON;

    sheet.appendChild(makeHead(help, titleId, closeButton));
    sheet.appendChild(makeStepList(help.steps || []));
    if (help.note) sheet.appendChild(makeElement('p', 'eh-note', help.note));

    if (help.more && help.more.label) {
      const moreLink = makeButton('eh-more', help.more.label);
      // Close first, so the longer page is not hidden behind the sheet.
      moreLink.addEventListener('click', function () {
        close();
        if (help.more.onclick) help.more.onclick();
      });
      sheet.appendChild(moreLink);
    }

    const gotItButton = makeButton('eh-ok', help.done || 'Got it');
    sheet.appendChild(gotItButton);

    function close() {
      if (sheet.open) sheet.close();
    }
    closeButton.addEventListener('click', close);
    gotItButton.addEventListener('click', close);

    // A tap on the dimmed area outside the sheet closes it.
    sheet.addEventListener('click', function (event) {
      const box = sheet.getBoundingClientRect();
      const isOutside =
        event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom;
      if (isOutside) close();
    });

    // However it closes (button, Esc, tap outside): tidy up and hand the focus back.
    sheet.addEventListener('close', function () {
      sheet.remove();
      if (opener && opener.focus) opener.focus({ preventScroll: true });
    });

    document.body.appendChild(sheet);
    sheet.showModal();
    gotItButton.focus({ preventScroll: true });
    return { close: close, element: sheet };
  }

  window.EllenialHelp = { button: button, open: open };
})();
