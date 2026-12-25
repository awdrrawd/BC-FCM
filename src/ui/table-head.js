/** 依 [文字, style, class] 清單在表頭列加上 <th>（好友／人員／房內人員三頁共用）。 */
function appendHeaderCells(row, columns) {
    for (const [text, style, className] of columns) {
        const th = document.createElement('th'); th.textContent = text;
        if (style) th.style.cssText = style;
        if (className) th.className = className;
        row.appendChild(th);
    }
}

export { appendHeaderCells };
