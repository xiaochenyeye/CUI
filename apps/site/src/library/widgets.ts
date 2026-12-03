import {
  Dialog, DialogDescription, DialogPanel, DialogTitle, Disclosure, DisclosureButton, DisclosurePanel,
  Listbox, ListboxButton, ListboxLabel, ListboxOption, ListboxOptions, Popover, PopoverButton,
  PopoverPanel, Switch, Tab, TabGroup, TabList, TabPanel, TabPanels,
} from '@headlessui/vue';
import {
  defineComponent, Fragment, h, nextTick, ref, render, watch, withDirectives,
  type ObjectDirective, type VNode,
} from 'vue';
import { pulse } from './motion';

// A post-patch directive sees the actual Headless UI state, including keyboard and outside dismissal.
// No mounted hook: inserting a card or its initial panel is silent.
const statePulse: ObjectDirective<HTMLElement, boolean | number> = {
  updated(root, { value, oldValue }) {
    if (value === oldValue) return;
    const showing = value !== false;
    const selector = showing ? '[data-pulse-panel]:not([hidden])' : '.library-trigger';
    pulse(root.querySelector<HTMLElement>(selector), showing ? 'gather' : 'burst');
  },
};

function preview(state: boolean | number, children: VNode[]) {
  return withDirectives(h('div', { class: 'library-preview' }, children), [[statePulse, state]]);
}

function card(widget: string, title: string, content: VNode) {
  return h('article', { class: 'library-card', 'data-widget': widget.toLowerCase() }, [
    h('div', { class: 'library-card-header' }, [
      h('span', { class: 'library-kicker', lang: 'en' }, widget), h('h3', title),
    ]), content,
  ]);
}

const trigger = { class: 'library-trigger', type: 'button' } as const;
const panel = { class: 'library-panel', 'data-pulse-panel': '' };
const actions = (...children: VNode[]) => h('div', { class: 'library-actions' }, children);
const status = (message: string) => h('p', { class: 'library-status', role: 'status' }, message);

const DisclosureCard = defineComponent(() => () => card('Disclosure', '交班记录',
  h(Disclosure, { as: 'div' }, {
    default: ({ open }: { open: boolean }) => preview(open, [
      h(DisclosureButton, trigger, () => open ? '收起交班记录' : '查看交班记录'),
      h(DisclosurePanel, panel, () => [h('strong', '夜班值守员 · 林青'), h('p', '备用电台已充满电，交班时请核对器材柜里的两块电池。')]),
    ]),
  }),
));

const roles = ['现场记者', '图片编辑', '值班主编'];
const ListboxCard = defineComponent(() => {
  const role = ref(roles[0]!);
  return () => card('Listbox', '审稿分工', h(Listbox, {
    as: 'div', modelValue: role.value, 'onUpdate:modelValue': (value: string) => { role.value = value; },
  }, {
    default: ({ open }: { open: boolean }) => preview(open, [
      h(ListboxLabel, { class: 'library-label' }, () => '本轮审稿人'),
      h(ListboxButton, trigger, () => role.value),
      h(ListboxOptions, { ...panel, class: 'library-panel library-options' }, () => roles.map(value =>
        h(ListboxOption, { key: value, value, class: 'library-option' }, () => value),
      )),
    ]),
  }));
});

const shifts = [
  ['早班', '08:00 · 核对选题', '记者整理采访提纲，提交当天的选题。'],
  ['午班', '14:00 · 校阅稿件', '编辑核对引文，为配图补上说明。'],
  ['晚班', '20:00 · 签发晚报', '主编确认版次，把定稿交给排版员。'],
] as const;
const TabsCard = defineComponent(() => {
  const index = ref(0);
  return () => card('Tabs', '编辑部排班', h(TabGroup, {
    selectedIndex: index.value, onChange: (value: number) => { index.value = value; },
  }, () => preview(index.value, [
    h(TabList, { class: 'library-actions library-tablist', 'aria-label': '编辑部班次' }, () =>
      shifts.map(([label]) => h(Tab, { class: 'library-tab', key: label }, () => label))),
    h(TabPanels, {}, () => shifts.map(([label, title, body]) =>
      h(TabPanel, { key: label }, () => h('div', panel, [h('strong', title), h('p', body)])))),
  ])));
});

const SwitchCard = defineComponent(() => {
  const enabled = ref(false);
  return () => card('Switch', '值班提醒', preview(enabled.value, [
    h(Switch, {
      ...trigger, class: 'library-trigger library-switch', 'data-pulse-panel': '',
      'aria-label': '交班前提醒', modelValue: enabled.value,
      'onUpdate:modelValue': (value: boolean) => { enabled.value = value; },
    }, () => [h('span', { class: 'library-switch-track', 'aria-hidden': 'true' }, [h('span', { class: 'library-switch-thumb' })]), '交班前提醒']),
    status(enabled.value ? '已开启，将在交班前 10 分钟提醒。' : '已关闭交班提醒。'),
  ]));
});

const DialogCard = defineComponent(() => {
  const open = ref(false);
  const edition = ref(1);
  const source = ref<HTMLElement | null>(null);
  const surface = ref<HTMLElement | null>(null);
  const close = () => { open.value = false; };
  watch(open, async showing => {
    await nextTick(); // The open surface lives in Headless UI's body portal.
    const target = showing ? surface.value : source.value;
    if (showing === open.value && target?.isConnected) pulse(target, showing ? 'gather' : 'burst');
  }, { flush: 'post' });
  return () => card('Dialog', '签发版次', h('div', { class: 'library-preview' }, [
    actions(h('button', { ...trigger, ref: source, onClick: () => { open.value = true; } }, '签发下一版')),
    status(`当前已签发至第 ${edition.value} 版。`),
    h(Dialog, { open: open.value, onClose: close, class: 'library-dialog', 'data-cui-region': '' }, () => [
      h('div', { class: 'library-backdrop', 'aria-hidden': 'true' }),
      h(DialogPanel, { class: 'library-panel library-dialog-panel' }, () => h('div', { ref: surface, class: 'library-dialog-content' }, [
        h(DialogTitle, { as: 'h3' }, () => `签发第 ${edition.value + 1} 版？`),
        h(DialogDescription, {}, () => '确认后，排版员将收到新的版次。'),
        actions(h('button', { type: 'button', onClick: close }, '继续校对'),
          h('button', { ...trigger, onClick: () => { edition.value++; close(); } }, '确认签发')),
      ])),
    ]),
  ]));
});

const PopoverCard = defineComponent(() => {
  const called = ref(false);
  return () => card('Popover', '联络值班员', h(Popover, { as: 'div' }, {
    default: ({ open, close }: { open: boolean; close: () => void }) => preview(open, [
      h(PopoverButton, trigger, () => '查看联络卡'),
      h(PopoverPanel, { ...panel, focus: true }, () => [
        h('strong', '值班协调员 · 周禾'), h('p', '值班室分机 306'),
        actions(h('button', { type: 'button', onClick: () => { called.value = !called.value; close(); } }, called.value ? '撤销联络标记' : '标记已联络')),
      ]),
      status(called.value ? '已联络值班员。' : '待联络。'),
    ]),
  }));
});

const Widgets = defineComponent(() => () => h(Fragment, null, [
  h(DisclosureCard), h(ListboxCard), h(TabsCard), h(SwitchCard), h(DialogCard), h(PopoverCard),
]));

export function mountWidgets(host: HTMLElement): () => void {
  render(h(Widgets), host);
  return () => render(null, host);
}
