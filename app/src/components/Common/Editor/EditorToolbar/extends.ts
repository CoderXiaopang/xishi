import { BlinkoStore } from "@/store/blinkoStore"
import { RootStore } from "@/store/root"
import { LinkStore } from "@/store/linkStore"

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

export const Extend: IHintExtend[] = [{
  key: '#',
  hint(value: string) {
    const blinko = RootStore.Get(BlinkoStore)
    return blinko.tagList?.value?.pathTags.filter(i =>
      i.toLowerCase().includes(value.toLowerCase().replace("#", ''))
    ).map(i => {
      return {
        html: `<span class="blinko-tag-hint">#${i}</span>`,
        value:`#${i}&nbsp;`
      }
    }) ?? []
  }
}, {
  // [[ links to another note by its title (type a space before [[ in running text)
  key: '[[',
  async hint(value: string) {
    const links = RootStore.Get(LinkStore)
    await links.ensure()
    return links.search(value.replace(/^\[\[/, '').replace(/\]+$/, '')).map((n) => ({
      html: `<span class="blinko-tag-hint">↗ ${escapeHtml(n.title)}</span>`,
      value: `[[${escapeHtml(n.title)}]]&nbsp;`,
    }))
  }
}]

export const AIExtend: IHintExtend[] = [{
  key: '@',
  hint() {
    return [{
      html: `<span class="blinko-tag-hint">Blinko AI</span>`,
      value: `@Blinko AI&nbsp;`
    }]
  }
}]
