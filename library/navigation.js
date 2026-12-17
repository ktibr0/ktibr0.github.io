// Native modal keeps focus inside the rules and returns it to the opener.
const rulesDialog = document.getElementById('game-rules');
for (const opener of document.querySelectorAll('.game-nav button[aria-controls="game-rules"]')) {
  opener.addEventListener('click', () => rulesDialog.showModal());
}
// The games listen for physical keyboard input on document.
rulesDialog.addEventListener('keydown', event => event.stopPropagation());
