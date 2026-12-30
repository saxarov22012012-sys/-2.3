const ICON_PATHS = {
  pistol: `
    <path d="M20 17h91v20H82l-9 13H57L47 77H25l9-31H20z"/>
    <path d="M91 37h35v9H91z" opacity=".65"/>
    <path d="M65 43h24v7H65zM42 48h18v5H42z" fill="#0b1728"/>
  `,
  smg: `
    <path d="M14 25h25v-9h18v9h54v17h14v10h-14v9H75l-8 20H48l5-20H35L27 66H10l8-25H14z"/>
    <path d="M58 42h25v27H58z"/>
    <path d="M83 29h45v7H83z" fill="#0b1728"/>
    <path d="M105 18h28v7h-28z"/>
  `,
  rifle: `
    <path d="M8 29h30v-8h22v8h67v13h25v8h-25v8H91l-8 17H61l5-17H37L25 65H7l9-22H8z"/>
    <path d="M63 42h27v25H63z"/>
    <path d="M78 15h42v7H78z"/>
    <path d="M88 22h8v10h-8zM108 22h8v10h-8z"/>
    <path d="M105 32h48v5h-48z" fill="#0b1728"/>
  `,
  shotgun: `
    <path d="M12 27h28V18h20v9h76v12h24v8h-24v8H85l-8 18H55l5-18H36L25 63H8l9-22H12z"/>
    <path d="M57 42h31v13H57z"/>
    <path d="M83 25h55v5H83zM83 34h55v5H83z" fill="#0b1728"/>
    <path d="M105 43h28v7h-28z"/>
  `,
  molotov: `
    <path d="M67 7h26v8H67zM72 15h16v13l10 14v25c0 5-4 8-9 8H71c-5 0-9-3-9-8V42l10-14V15z"/>
    <path d="M72 39h16v20H72z" fill="#0b1728" opacity=".55"/>
    <path d="M91 12c8-9 17-6 22 2-9-2-14 1-17 8z" opacity=".8"/>
  `,
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

export function weaponIcon(weaponId) {
  const paths = ICON_PATHS[weaponId] || ICON_PATHS.pistol;
  return `<svg class="weapon-icon-svg" data-weapon-icon="${escapeHtml(weaponId)}" viewBox="0 0 160 80" fill="currentColor" aria-hidden="true" focusable="false" stroke-linejoin="round">${paths}</svg>`;
}
