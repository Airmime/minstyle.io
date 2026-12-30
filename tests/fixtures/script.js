// A name in a comment is not rendered: "ms-wrong-comment", don't read it.
/* Nor here: <p class="ms-wrong-block">. */
import helper from "ms-wrong-package";
import other from './ms-wrong-path.js';

const start = 3, ms = 5, quote = /["'`]/;
const elapsed = ms-start;

const button = document.createElement('button');
button.className = "ms-btn ms-wrong-double";
button.classList.add('ms-primary', 'ms-wrong-single');
button.className = `ms-btn ${start > 2 ? `ms-wrong-nested` : ''} ms-wrong-after ms-${start}`;
button.className = 'ms-btn ms-' + start;
button.className = 'ms-btn ms-wrong-glued' + start;
button.style.setProperty('--ms-wrong-token', 'red');

document.querySelector('.ms-wrong-selector:not(.ms-active) .ms-btn');
document.querySelector('#ms-wrong-id');
document.getElementById('ms-wrong-by-id');
button.dataset.url = 'https://example.com/ms-wrong-url/ms-wrong-file.png';
button.dataset.file = 'ms-wrong-file.svg';
button.dataset.command = 'ms-wrong-scheme:display';

// Markup in a string is read like any other, and reported once.
const row = `<li><span class="ms-badge ms-wrong-markup">${start}</span></li>`;
const card = '<div class="ms-card">' + row + '</div>';

if (start <ms) button.className = 'ms-fullwidth';
