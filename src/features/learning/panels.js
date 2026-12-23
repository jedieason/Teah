export function node(tag, text, parent, className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    parent?.append(element);
    return element;
}
export function section(parent, title, description) {
    const card = node('section', null, parent, 'panel-card');
    node('h3', title, card);
    if (description) node('p', description, card, 'panel-muted');
    return card;
}
export function empty(parent, title, description) {
    const card = node('div', null, parent, 'panel-empty');
    node('strong', title, card);
    if (description) node('p', description, card);
}
export function metric(parent, label, value, detail) {
    const card = node('div', null, parent, 'panel-metric');
    node('span', label, card, 'panel-muted');
    node('strong', value, card);
    if (detail) node('small', detail, card, 'panel-muted');
}
