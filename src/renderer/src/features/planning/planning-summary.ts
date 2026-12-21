import { workItemUrl } from '@shared/azure'
import type { PlanningItem } from '@shared/dashboards'
import { spToHours, type StoryPointsTable } from '@shared/story-points'
import { formatHours, formatNumber, t, tPlural } from '../../i18n'
import {
  anticipatedDiscount,
  capacityRatio,
  capacityStatus,
  comparePlanningItems,
  type CapacityStatus,
  type PlanningRow
} from './planning-rules'
import {
  memberTotal,
  type SelectionCapacity,
  type SprintAllocation,
  type TeamMember
} from './planning-allocation'

/**
 * Resumo do Planning para colar no Loop ou no Teams (RN-PLN-18, RN-PLN-19).
 *
 * O resumo é montado uma vez, como dado, e só depois vira HTML e Markdown: as
 * duas saídas vão juntas para a área de transferência e precisam dizer a mesma
 * coisa.
 */

export type SummaryCell =
  | string
  | {
      text: string
      href?: string
      strong?: boolean
      /** Etiqueta depois do texto, como a de remanescente. */
      tag?: string
    }

export interface SummaryTable {
  /** Subtítulo da tabela, dentro da seção. */
  title?: string
  headers: string[]
  rows: SummaryCell[][]
}

/** Um parágrafo, com rótulo opcional, seguido ou não de uma lista. */
export interface SummaryBlock {
  label?: string
  text?: string
  bullets: string[]
}

export interface SummarySection {
  title: string
  note?: string
  /** Texto corrido da seção; hoje só o objetivo da sprint usa. */
  body?: SummaryBlock[]
  tables: SummaryTable[]
}

export interface PlanningSummary {
  title: string
  subtitle: string
  sections: SummarySection[]
}

export interface PlanningSummaryInput {
  /** `null` no Perfil de demonstração: o item sai sem link (RN-SEC-27). */
  organization: string | null
  /** Nome do Produto ou do Grupo selecionado. */
  selectionName: string
  sprintLabel: string
  /** Data e hora da geração, já formatadas. */
  generatedAt: string
  /** Produtos da seleção, na ordem da Configuração. */
  products: Array<{ id: string; name: string }>
  isGroup: boolean
  /**
   * Todos os itens da tela, marcados ou não, do Azure e remanescentes. Uma linha
   * com `leftover` ou `anticipated` sai com o rateio na etiqueta (RN-PLN-19).
   */
  items: PlanningRow[]
  uncheckedIds: ReadonlySet<number>
  manualIds: ReadonlySet<number>
  effort: { frontend: boolean; backend: boolean; qa: boolean }
  /** Capacidade da seleção, pela alocação do time (RN-PLN-15). */
  capacity: SelectionCapacity
  sprintDays: number
  productiveHoursPerDay: number
  /** Time e alocação da sprint; `allocation` é `null` quando ela não tem uma (RN-PLN-28). */
  team: { members: TeamMember[]; allocation: SprintAllocation | null }
  storyPoints: StoryPointsTable
  /** Objetivo da sprint aceito pelo PO (RN-PLN-20). Vazio, a seção não existe. */
  goal?: string
  /** Lista os desmarcados numa seção à parte, como evidência do que não coube (RN-PLN-18). */
  showUnchecked?: boolean
}

type Discipline = 'frontend' | 'backend' | 'qa'

// O Loop descarta cor de fundo ao colar; o símbolo carrega a situação no lugar dela.
const STATUS_SYMBOL: Record<CapacityStatus, string> = { ok: '🟢', warning: '🟡', over: '🔴' }

const NONE = '—'

function points(value: number | null): string {
  return value === null ? NONE : formatNumber(value, value % 1 === 0 ? 0 : 1)
}

function statusLabel(status: CapacityStatus): string {
  const label = {
    ok: t('planning.capacityWithin'),
    warning: t('planning.capacityAtLimit'),
    over: t('planning.capacityOver')
  }[status]
  return `${STATUS_SYMBOL[status]} ${label}`
}

function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`
}

const strong = (text: string): SummaryCell => ({ text, strong: true })

/**
 * O objetivo é texto do PO (RN-PLN-20). Duas convenções viram formatação, e só
 * elas: `Rótulo: texto` no começo da linha e `- item` de lista.
 */
export function goalBlocks(goal: string): SummaryBlock[] {
  const blocks: SummaryBlock[] = []
  for (const line of goal.split('\n').map((l) => l.trim())) {
    if (!line) continue
    const bullet = /^[-•]\s+(.*)$/.exec(line)
    if (bullet) {
      if (!blocks.length) blocks.push({ bullets: [] })
      blocks[blocks.length - 1].bullets.push(bullet[1])
      continue
    }
    const labelled = /^([^:]{1,40}):\s*(.*)$/.exec(line)
    blocks.push(
      labelled
        ? { label: labelled[1], ...(labelled[2] ? { text: labelled[2] } : {}), bullets: [] }
        : { text: line, bullets: [] }
    )
  }
  return blocks
}

export function buildPlanningSummary(input: PlanningSummaryInput): PlanningSummary {
  const { effort, storyPoints } = input
  const sorted = [...input.items].sort(comparePlanningItems)
  const checked = sorted.filter((item) => !input.uncheckedIds.has(item.id))
  const uncheckedCount = sorted.length - checked.length

  const sum = (list: PlanningItem[], key: Discipline | 'total'): number =>
    list.reduce((total, item) => total + (item[key] ?? 0), 0)
  const hours = (key: 'frontend' | 'backend'): number =>
    Math.round(checked.reduce((total, item) => total + spToHours(item[key], storyPoints), 0) * 10) /
    10

  const productName = (id: string): string =>
    input.products.find((product) => product.id === id)?.name ?? id
  const round1 = (value: number): number => Math.round(value * 10) / 10

  const disciplines = (
    [
      { key: 'frontend', label: t('disciplines.front') },
      { key: 'backend', label: t('disciplines.back') },
      { key: 'qa', label: t('disciplines.qa') }
    ] as const
  ).filter(({ key }) => effort[key])

  // A capacidade só existe para frontend e backend (RN-PLN-17).
  const hasAllocation = input.team.allocation !== null
  const capacity = {
    frontend: input.capacity.frontend.hours,
    backend: input.capacity.backend.hours
  }
  const measured = disciplines.filter(
    (d): d is (typeof disciplines)[number] & { key: 'frontend' | 'backend' } => d.key !== 'qa'
  )
  const hasCapacity = measured.length > 0
  const allocated = { frontend: hours('frontend'), backend: hours('backend') }

  const usage = (allocatedHours: number, capacityTotal: number): SummaryCell[] => {
    // Sprint sem alocação não tem capacidade: cinza, não estouro (RN-PLN-28).
    if (!hasAllocation) return [NONE, `⚪ ${t('planning.capacityNone')}`]
    const ratio = capacityRatio(allocatedHours, capacityTotal)
    return [percent(ratio), statusLabel(capacityStatus(ratio))]
  }

  const overviewRows: SummaryCell[][] = disciplines.map(({ key, label }) => [
    label,
    points(sum(checked, key)),
    ...(hasCapacity ? (key === 'qa' ? [NONE, NONE] : usage(allocated[key], capacity[key])) : [])
  ])
  overviewRows.push([
    strong(t('planning.totalAll')),
    strong(points(sum(checked, 'total'))),
    ...(hasCapacity
      ? usage(
          measured.reduce((total, d) => total + allocated[d.key], 0),
          measured.reduce((total, d) => total + capacity[d.key], 0)
        )
      : [])
  ])

  const discount = anticipatedDiscount(checked)
  const anticipatedCount = checked.filter((item) => item.anticipated).length

  const overview: SummarySection = {
    title: t('planning.summary.overview'),
    // Quem lê o resumo não vê a tela: o desconto precisa estar dito (RN-PLN-25).
    ...(discount.total > 0
      ? {
          note: tPlural('planning.summary.anticipatedNote', anticipatedCount, {
            points: points(discount.total)
          })
        }
      : {}),
    tables: [
      {
        headers: [
          t('planning.summary.discipline'),
          t('planning.summary.points'),
          ...(hasCapacity ? [t('planning.summary.usage'), t('planning.summary.situation')] : [])
        ],
        rows: overviewRows
      }
    ]
  }

  if (input.isGroup) {
    const sprintTotal = sum(checked, 'total')
    overview.tables.push({
      headers: [
        t('common.product'),
        ...disciplines.map((d) => d.label),
        t('common.total'),
        t('planning.summary.sprintShare')
      ],
      rows: input.products.map((product) => {
        const own = checked.filter((item) => item.product === product.id)
        const total = sum(own, 'total')
        return [
          product.name,
          ...disciplines.map((d) => points(sum(own, d.key))),
          points(total),
          percent(sprintTotal > 0 ? total / sprintTotal : 0)
        ]
      })
    })
  }

  const goal = input.goal?.trim()
  const sections: SummarySection[] = [
    // Texto livre do PO ou rascunho da IA: escapado nas duas saídas (RN-SEC-26).
    ...(goal ? [{ title: t('planning.goal.title'), body: goalBlocks(goal), tables: [] }] : []),
    overview
  ]

  if (hasCapacity) {
    const selection = input.capacity
    const row = (label: string, value: (key: 'frontend' | 'backend') => string): SummaryCell[] => [
      label,
      ...measured.map((d) => value(d.key))
    ]
    const bugText = (value: number | null): string => (value === null ? NONE : percent(value / 100))
    const aggregate = input.products.length > 1
    const tables: SummaryTable[] = []
    if (hasAllocation) {
      tables.push({
        headers: ['', ...measured.map((d) => d.label)],
        rows: [
          row(t('planning.summary.devs'), (key) => points(selection[key].people)),
          row(
            aggregate ? t('planning.summary.bugReserveAverage') : t('planning.summary.bugReserve'),
            (key) => bugText(selection[key].bugPercent)
          ),
          row(t('planning.summary.capacity'), (key) => formatHours(round1(capacity[key]))),
          row(t('planning.summary.allocated'), (key) => formatHours(allocated[key])),
          row(t('planning.summary.balance'), (key) =>
            formatHours(round1(capacity[key] - allocated[key]))
          )
        ]
      })
    }

    // Cada Produto contra a própria capacidade (RN-PLN-29).
    if (aggregate && hasAllocation) {
      const byProduct = (productId: string, key: 'frontend' | 'backend'): number =>
        round1(
          checked
            .filter((item) => item.product === productId)
            .reduce((total, item) => total + spToHours(item[key], storyPoints), 0)
        )
      tables.push({
        title: t('planning.summary.byProduct'),
        headers: [
          t('common.product'),
          ...measured.flatMap((d) => [
            t('planning.summary.devsOf', { discipline: d.label }),
            t('planning.summary.bugsOf', { discipline: d.label }),
            t('planning.summary.allocatedOf', { discipline: d.label })
          ])
        ],
        rows: selection.products.map((product) => [
          productName(product.productId),
          ...measured.flatMap((d) => {
            const done = byProduct(product.productId, d.key)
            const ratio = capacityRatio(done, product[d.key].hours)
            return [
              points(product[d.key].people),
              bugText(product[d.key].bugPercent),
              `${formatHours(done)} / ${formatHours(round1(product[d.key].hours))} ${STATUS_SYMBOL[capacityStatus(ratio)]}`
            ]
          })
        ])
      })
    }

    // Quem está na seleção: a tabela da Squad, ou as pessoas do Produto (RN-PLN-18).
    const allocation = input.team.allocation
    if (allocation) {
      const productIds = input.products.map((p) => p.id)
      const members = input.team.members.filter(
        (m) => memberTotal(allocation, m.id, productIds) > 0
      )
      const disciplineLabel = (m: TeamMember): string =>
        m.discipline ? t(`disciplines.${m.discipline}`) : t('planning.allocation.noDiscipline')
      if (members.length > 0) {
        tables.push(
          aggregate
            ? {
                title: t('planning.summary.teamAllocation'),
                headers: [
                  t('planning.allocation.member'),
                  t('planning.allocation.discipline'),
                  ...input.products.map((p) => p.name),
                  t('planning.allocation.inSprint')
                ],
                rows: members.map((m) => [
                  m.name,
                  disciplineLabel(m),
                  ...productIds.map((id) => {
                    const value = allocation[m.id]?.[id]
                    return value ? `${value}%` : NONE
                  }),
                  `${memberTotal(allocation, m.id, productIds)}%`
                ])
              }
            : {
                title: t('planning.summary.whoIsHere', { product: input.products[0].name }),
                headers: [
                  t('planning.allocation.member'),
                  t('planning.allocation.discipline'),
                  t('planning.summary.allocation')
                ],
                rows: members.map((m) => [
                  m.name,
                  disciplineLabel(m),
                  `${allocation[m.id]?.[productIds[0]] ?? 0}%`
                ])
              }
        )
      }
    }

    sections.push({
      title: t('planning.capacityTitle'),
      note: hasAllocation
        ? t('planning.summary.capacityParams', {
            days: input.sprintDays,
            hours: formatHours(input.productiveHoursPerDay)
          })
        : t('planning.summary.noAllocation'),
      tables
    })
  }

  // "Front 50% · Back 25%", só das disciplinas ligadas na Configuração.
  const shareText = (
    share: { frontendPercent: number; backendPercent: number },
    skipZero: boolean
  ): string =>
    [
      effort.frontend && !(skipZero && share.frontendPercent === 0)
        ? t('planning.frontShare', { percent: share.frontendPercent })
        : null,
      effort.backend && !(skipZero && share.backendPercent === 0)
        ? t('planning.backShare', { percent: share.backendPercent })
        : null
    ]
      .filter((part): part is string => part !== null)
      .join(' · ')

  // Remanescente diz o que falta; antecipado, o que já foi feito (RN-PLN-19).
  const titleCell = (item: PlanningRow): SummaryCell => {
    if (item.anticipated) {
      const parts = shareText(item.anticipated, true)
      return {
        text: item.title,
        tag: parts
          ? t('planning.summary.anticipatedTag', { parts })
          : t('planning.anticipation.tag')
      }
    }
    if (item.leftover) {
      const parts = shareText(item.leftover, false)
      return {
        text: item.title,
        tag: parts ? t('planning.summary.leftoverTag', { parts }) : t('planning.leftover')
      }
    }
    return input.manualIds.has(item.id)
      ? { text: item.title, tag: t('planning.leftover') }
      : item.title
  }

  // Antecipado mostra o que fica e o valor do Azure: "6 (de 8)" (RN-PLN-25).
  const withOriginal = (value: number | null, original: number | null | undefined): string =>
    original === undefined || original === value
      ? points(value)
      : t('planning.summary.ofOriginal', { points: points(value), original: points(original) })

  // Marcados e desmarcados saem na mesma tabela, para quem lê comparar as duas.
  const itemTable = (list: PlanningRow[]): SummaryTable[] => {
    if (list.length === 0) return []
    const rows: SummaryCell[][] = list.map((item) => [
      {
        text: `#${item.id}`,
        href: input.organization === null ? undefined : workItemUrl(input.organization, item.id)
      },
      titleCell(item),
      ...(input.isGroup ? [productName(item.product)] : []),
      item.priority === null ? NONE : t('planning.priorityShort', { priority: item.priority }),
      ...disciplines.map((d) =>
        withOriginal(item[d.key], d.key === 'qa' ? undefined : item.anticipated?.original[d.key])
      ),
      strong(withOriginal(item.total, item.anticipated?.original.total))
    ])
    rows.push([
      strong(t('common.total')),
      tPlural('common.itemCount', list.length),
      ...(input.isGroup ? [''] : []),
      '',
      ...disciplines.map((d) => strong(points(sum(list, d.key)))),
      strong(points(sum(list, 'total')))
    ])
    return [
      {
        headers: [
          t('common.id'),
          t('common.title'),
          ...(input.isGroup ? [t('common.product')] : []),
          t('planning.priority'),
          ...disciplines.map((d) => d.label),
          t('common.total')
        ],
        rows
      }
    ]
  }

  const listUnchecked = Boolean(input.showUnchecked) && uncheckedCount > 0
  const itemNotes = [
    checked.length === 0 ? t('planning.summary.empty') : null,
    uncheckedCount > 0 && !listUnchecked
      ? tPlural('planning.summary.uncheckedNote', uncheckedCount)
      : null
  ].filter((note): note is string => note !== null)

  sections.push({
    title: t('planning.sprintItems'),
    ...(itemNotes.length > 0 ? { note: itemNotes.join(' ') } : {}),
    tables: itemTable(checked)
  })

  if (listUnchecked) {
    sections.push({
      title: t('planning.summary.outOfSprint'),
      note: t('planning.summary.outOfSprintNote'),
      tables: itemTable(sorted.filter((item) => input.uncheckedIds.has(item.id)))
    })
  }

  return {
    title: t('planning.summary.docTitle', { sprint: input.sprintLabel }),
    subtitle: [
      input.selectionName,
      t('planning.summary.generatedAt', { date: input.generatedAt })
    ].join(' · '),
    sections
  }
}

// ─── Saídas ──────────────────────────────────────────────────────────────────

/** O título do item vem do Azure e vai para `innerHTML` na prévia: nada dele é marcação. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function cellHtml(cell: SummaryCell): string {
  if (typeof cell === 'string') return escapeHtml(cell)
  let html = escapeHtml(cell.text)
  if (cell.href) html = `<a href="${escapeHtml(cell.href)}">${html}</a>`
  if (cell.strong) html = `<strong>${html}</strong>`
  if (cell.tag) html += ` <strong>[${escapeHtml(cell.tag)}]</strong>`
  return html
}

export function summaryToHtml(summary: PlanningSummary): string {
  const table = ({ title, headers, rows }: SummaryTable): string =>
    (title ? `<h3>${escapeHtml(title)}</h3>` : '') +
    '<table><thead><tr>' +
    headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('') +
    '</tr></thead><tbody>' +
    rows
      .map((row) => `<tr>${row.map((cell) => `<td>${cellHtml(cell)}</td>`).join('')}</tr>`)
      .join('') +
    '</tbody></table>'

  const block = ({ label, text, bullets }: SummaryBlock): string =>
    (label || text
      ? '<p>' +
        (label ? `<strong>${escapeHtml(label)}:</strong>` : '') +
        (label && text ? ' ' : '') +
        escapeHtml(text ?? '') +
        '</p>'
      : '') +
    (bullets.length
      ? `<ul>${bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
      : '')

  return (
    `<h1>${escapeHtml(summary.title)}</h1><p>${escapeHtml(summary.subtitle)}</p>` +
    summary.sections
      .map(
        (section) =>
          `<h2>${escapeHtml(section.title)}</h2>` +
          (section.note ? `<p>${escapeHtml(section.note)}</p>` : '') +
          (section.body ?? []).map(block).join('') +
          section.tables.map(table).join('')
      )
      .join('')
  )
}

/** Barra vertical ou quebra de linha no título quebrariam a tabela em Markdown. */
function escapeMarkdown(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\s*\r?\n\s*/g, ' ')
}

function cellMarkdown(cell: SummaryCell): string {
  if (typeof cell === 'string') return escapeMarkdown(cell)
  let markdown = escapeMarkdown(cell.text)
  if (cell.href) markdown = `[${markdown}](${cell.href})`
  if (cell.strong && markdown !== '') markdown = `**${markdown}**`
  if (cell.tag) markdown += ` **\\[${escapeMarkdown(cell.tag)}\\]**`
  return markdown
}

export function summaryToMarkdown(summary: PlanningSummary): string {
  const line = (cells: string[]): string => `| ${cells.join(' | ')} |`
  const table = ({ title, headers, rows }: SummaryTable): string =>
    [
      ...(title ? [`### ${escapeMarkdown(title)}`, ''] : []),
      line(headers.map(escapeMarkdown)),
      line(headers.map(() => '---')),
      ...rows.map((row) => line(row.map(cellMarkdown)))
    ].join('\n')

  const blocks = [`# ${escapeMarkdown(summary.title)}`, escapeMarkdown(summary.subtitle)]
  for (const section of summary.sections) {
    blocks.push(`## ${escapeMarkdown(section.title)}`)
    if (section.note) blocks.push(escapeMarkdown(section.note))
    for (const { label, text, bullets } of section.body ?? []) {
      const head = [label ? `**${escapeMarkdown(label)}:**` : '', escapeMarkdown(text ?? '')]
        .filter((part) => part !== '')
        .join(' ')
      if (head) blocks.push(head)
      if (bullets.length) blocks.push(bullets.map((item) => `- ${escapeMarkdown(item)}`).join('\n'))
    }
    blocks.push(...section.tables.map(table))
  }
  return `${blocks.join('\n\n')}\n`
}
