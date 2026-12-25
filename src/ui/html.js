// HTML 跳脫的唯一實作。結果可安全放進文字節點與加引號的屬性值。
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => HTML_ESCAPES[char]);
}

export { escapeHtml };
