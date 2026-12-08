import './page-directory.css';

export const pageHref = (index: number) => `#/page/${index}`;

export function pageFromLocation(count: number) {
  const match = /^#\/page\/(\d+)$/.exec(location.hash);
  const page = match ? Number(match[1]) : 0;
  return page < count ? page : 0;
}

export function setupDirectory(pages: HTMLElement[], select: (index: number) => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#page-directory')!;
  const opener = document.querySelector<HTMLButtonElement>('#outside-index')!;
  const list = dialog.querySelector<HTMLElement>('#directory-list')!;
  const search = dialog.querySelector<HTMLInputElement>('#directory-search')!;
  const empty = dialog.querySelector<HTMLElement>('#directory-empty')!;
  const groups = new Map<string, HTMLElement>();
  const entries = pages.map((page, index) => {
    const section = page.dataset.section || '书页';
    let group = groups.get(section);
    if (!group) {
      group = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = section;
      group.append(heading); list.append(group); groups.set(section, group);
    }
    const title = page.dataset.pageTitle || section;
    const link = document.createElement('a');
    link.href = pageHref(index);
    link.dataset.index = String(index);
    const number = document.createElement('small');
    number.textContent = String(index).padStart(2,'0');
    link.append(title, number); group.append(link);
    return {link, index, text: `${section} ${title}`.toLowerCase()};
  });
  function filter() {
    const query = search.value.trim().toLowerCase();
    for (const {link,index,text} of entries) link.hidden = /^\d+$/.test(query) ? index !== Number(query) : !text.includes(query);
    for (const group of groups.values()) group.hidden = !group.querySelector('a:not([hidden])');
    empty.hidden = entries.some(entry => !entry.link.hidden);
  }
  opener.onclick = () => {
    search.value = ''; filter(); dialog.showModal(); search.focus();
    list.querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest'});
  };
  search.oninput = filter;
  dialog.querySelector<HTMLButtonElement>('#directory-close')!.onclick = () => dialog.close();
  dialog.onclick = event => {
    if(event.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if(event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    }
  };
  list.onclick = event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-index]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault(); dialog.close(); select(Number(link.dataset.index));
  };
  return { dialog, mark(index: number) {
    for(const entry of entries) {
      if(entry.index === index) entry.link.setAttribute('aria-current','page');
      else entry.link.removeAttribute('aria-current');
    }
  } };
}
