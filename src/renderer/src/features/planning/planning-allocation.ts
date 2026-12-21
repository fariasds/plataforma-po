import type { Configuration, Squad } from '@shared/config/schema'
import type { TeamMemberRef } from '@shared/dashboards'

/**
 * Time, alocação e capacidade do Planning (RN-PLN-15, RN-PLN-27, RN-PLN-28).
 * Lógica pura: a tela e o resumo compartilhado calculam pelo mesmo caminho, e a
 * regressão também.
 */

export type MemberDiscipline = 'frontend' | 'backend' | 'qa'

export interface TeamMember {
  /** ID do Azure, ou `manual-…` para quem foi adicionado à mão. */
  id: string
  name: string
  /** `null` até o PO escolher: pessoa sem disciplina não conta na capacidade. */
  discipline: MemberDiscipline | null
}

/** Percentual de cada pessoa em cada Produto: `alocação[pessoa][Produto]`. */
export type SprintAllocation = Record<string, Record<string, number>>

/** Todas as sprints de uma Squad, pela chave da Sprint unificada. */
export type AllocationBook = Record<string, SprintAllocation>

export interface ProductBugs {
  frontBugPercent: number
  backBugPercent: number
}

/** Sem Squads, o Perfil faz o papel de uma Squad só (RN-PLN-22). */
export const PROFILE_POOL = 'perfil'

// ─── Squad: de quem é o time e onde se edita ─────────────────────────────────

export interface AllocationPool {
  /** ID que indexa o time, a alocação e os dias nos Dados de trabalho. */
  id: string
  /** Produtos com sprint da Squad, na ordem da Configuração da Squad. */
  productIds: string[]
  /** A visão Squad inteira, quando existe (dois ou mais Produtos, todos com sprint). */
  wholeId: string | null
}

export function allocationPool(
  config: Pick<Configuration, 'products'>,
  squad: Pick<Squad, 'id' | 'products'> | null
): AllocationPool {
  const sprint = new Set(config.products.filter((p) => p.cadence === 'sprints').map((p) => p.id))
  if (!squad) {
    return { id: PROFILE_POOL, productIds: [...sprint], wholeId: null }
  }
  const productIds = squad.products.filter((id) => sprint.has(id))
  const hasWhole = squad.products.length > 1 && productIds.length === squad.products.length
  return { id: squad.id, productIds, wholeId: hasWhole ? squad.id : null }
}

/**
 * Onde a alocação e os dias se editam (RN-PLN-22): na Squad inteira, quando ela
 * existe; sem ela, em cada visão.
 */
export function canEditAllocation(pool: AllocationPool, selectionId: string): boolean {
  return pool.wholeId === null || pool.wholeId === selectionId
}

// ─── Time ────────────────────────────────────────────────────────────────────

/**
 * Acrescenta quem veio do Azure e ainda não está no time. Quem já está fica como
 * está, com a disciplina que o PO escolheu; ninguém sai (RN-PLN-27).
 */
export function mergeAzureMembers(team: TeamMember[], fetched: TeamMemberRef[]): TeamMember[] {
  const known = new Set(team.map((m) => m.id))
  const added = fetched
    .filter((m) => !known.has(m.id))
    .map((m) => ({ id: m.id, name: m.name, discipline: null }))
  return [...team, ...added]
}

export function addManualMember(team: TeamMember[], name: string, id: string): TeamMember[] {
  return [...team, { id, name: name.trim(), discipline: null }]
}

export function setDiscipline(
  team: TeamMember[],
  memberId: string,
  discipline: MemberDiscipline | null
): TeamMember[] {
  return team.map((m) => (m.id === memberId ? { ...m, discipline } : m))
}

/** Tira a pessoa do time e da alocação de todas as sprints (RN-PLN-27). */
export function removeMember(
  team: TeamMember[],
  book: AllocationBook,
  memberId: string
): { team: TeamMember[]; book: AllocationBook } {
  const nextBook: AllocationBook = {}
  for (const [sprintKey, allocation] of Object.entries(book)) {
    const rest = { ...allocation }
    delete rest[memberId]
    nextBook[sprintKey] = rest
  }
  return { team: team.filter((m) => m.id !== memberId), book: nextBook }
}

// ─── Alocação ────────────────────────────────────────────────────────────────

/** Percentual inteiro de 0 a 100; o que não é número vira 0. */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

export function setPercent(
  allocation: SprintAllocation,
  memberId: string,
  productId: string,
  percent: number
): SprintAllocation {
  const value = clampPercent(percent)
  const others = { ...allocation[memberId] }
  delete others[productId]
  return { ...allocation, [memberId]: value > 0 ? { ...others, [productId]: value } : others }
}

/** Soma da pessoa nos Produtos dados: a coluna "Na sprint" (RN-PLN-28). */
export function memberTotal(
  allocation: SprintAllocation,
  memberId: string,
  productIds: string[]
): number {
  const row = allocation[memberId] ?? {}
  return productIds.reduce((sum, id) => sum + (row[id] ?? 0), 0)
}

/**
 * A sprint mais recente, anterior a esta, que tem alocação (RN-PLN-28). A chave
 * da sprint começa pela data de início, então a ordem de texto é a do calendário.
 */
export function previousSprintKey(book: AllocationBook, sprintKey: string): string | null {
  const earlier = Object.keys(book)
    .filter((key) => key < sprintKey)
    .sort()
  return earlier.length > 0 ? earlier[earlier.length - 1] : null
}

/**
 * Rótulo de uma sprint pela chave (`2026-09-21_2026-10-02`), no formato do seletor:
 * a sprint de onde se copia pode ser anterior às que o seletor lista (RN-PLN-01).
 */
export function sprintKeyLabel(key: string): string {
  const fmt = (date: string): string => {
    const [year, month, day] = date.split('-').map(Number)
    return new Date(year, month - 1, day).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short'
    })
  }
  const [start, finish] = key.split('_')
  return start && finish ? `${fmt(start)} → ${fmt(finish)}` : key
}

/** Copia os percentuais; a disciplina é da pessoa, não da sprint. */
export function copyAllocation(
  book: AllocationBook,
  from: string,
  to: string,
  team: TeamMember[]
): AllocationBook {
  const members = new Set(team.map((m) => m.id))
  const source = book[from] ?? {}
  const copy: SprintAllocation = {}
  for (const [memberId, row] of Object.entries(source)) {
    if (members.has(memberId)) copy[memberId] = { ...row }
  }
  return { ...book, [to]: copy }
}

// ─── Capacidade ──────────────────────────────────────────────────────────────

export interface DisciplineCapacity {
  /** Pessoas alocadas: soma dos percentuais ÷ 100. */
  people: number
  /** Horas depois da reserva a bugs. */
  hours: number
  /** % de bugs: o do Produto, ou a média ponderada pelas horas; `null` sem horas. */
  bugPercent: number | null
}

export interface ProductCapacity {
  productId: string
  frontend: DisciplineCapacity
  backend: DisciplineCapacity
}

export interface SelectionCapacity {
  frontend: DisciplineCapacity
  backend: DisciplineCapacity
  /** Um por Produto da seleção, na ordem dada. */
  products: ProductCapacity[]
}

export interface CapacityInput {
  team: TeamMember[]
  allocation: SprintAllocation
  productIds: string[]
  bugs: (productId: string) => ProductBugs
  sprintDays: number
  productiveHoursPerDay: number
}

/**
 * Capacidade por Produto e por disciplina, somada na seleção (RN-PLN-15). O % de
 * bugs da seleção é `1 − capacidade ÷ horas antes da reserva`: a média dos
 * Produtos ponderada pelas horas de cada um.
 */
export function allocationCapacity(input: CapacityInput): SelectionCapacity {
  const perPerson = input.productiveHoursPerDay * input.sprintDays
  const disciplineOf = new Map(input.team.map((m) => [m.id, m.discipline]))

  const people = (productId: string, discipline: 'frontend' | 'backend'): number => {
    let sum = 0
    for (const [memberId, row] of Object.entries(input.allocation)) {
      if (disciplineOf.get(memberId) === discipline) sum += row[productId] ?? 0
    }
    return sum / 100
  }

  const gross = { frontend: 0, backend: 0 }
  const products = input.productIds.map((productId): ProductCapacity => {
    const bugs = input.bugs(productId)
    const of = (discipline: 'frontend' | 'backend', bugPercent: number): DisciplineCapacity => {
      const n = people(productId, discipline)
      gross[discipline] += n * perPerson
      // Multiplicar antes de dividir evita 62,999… no lugar de 63.
      return { people: n, hours: (n * perPerson * (100 - bugPercent)) / 100, bugPercent }
    }
    return {
      productId,
      frontend: of('frontend', bugs.frontBugPercent),
      backend: of('backend', bugs.backBugPercent)
    }
  })

  // Um Produto só: a seleção é ele, com o % de bugs dele mesmo sem ninguém alocado.
  if (products.length === 1) {
    const [only] = products
    return { frontend: only.frontend, backend: only.backend, products }
  }

  const total = (discipline: 'frontend' | 'backend'): DisciplineCapacity => {
    const peopleSum = products.reduce((s, p) => s + p[discipline].people, 0)
    const hours = products.reduce((s, p) => s + p[discipline].hours, 0)
    const g = gross[discipline]
    return { people: peopleSum, hours, bugPercent: g > 0 ? (1 - hours / g) * 100 : null }
  }
  return { frontend: total('frontend'), backend: total('backend'), products }
}
