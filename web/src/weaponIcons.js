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

export function weaponCarousel(items, label, interactive = false) {
  const slides = items.map((item) => {
    const content = `
      <span class="weapon-carousel-icon" style="--card-color:${item.color}">${weaponIcon(item.id)}</span>
      <span class="weapon-carousel-name">${escapeHtml(item.name)}</span>
      ${item.note ? `<span class="weapon-carousel-note">${escapeHtml(item.note)}</span>` : ''}
    `;
    if (!interactive) {
      return `<div class="weapon-carousel-item">${content}</div>`;
    }
    return `<button type="button" class="weapon-carousel-item ${item.selected ? 'active' : ''}" data-action="carousel-equip" data-weapon="${escapeHtml(item.id)}" aria-pressed="${Boolean(item.selected)}">${content}</button>`;
  }).join('');
  return `
    <div class="weapon-carousel" role="region" aria-label="${escapeHtml(label)}">
      <div class="weapon-carousel-track" tabindex="0">${slides}</div>
      <span class="weapon-carousel-center" aria-hidden="true"></span>
      <div class="weapon-carousel-controls">
        <button type="button" class="weapon-carousel-arrow" data-action="carousel-prev" aria-label="Предыдущее оружие">←</button>
        <button type="button" class="weapon-carousel-arrow" data-action="carousel-next" aria-label="Следующее оружие">→</button>
      </div>
    </div>
  `;
}
