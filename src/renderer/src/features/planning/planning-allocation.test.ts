import { describe, expect, it } from 'vitest'
import {
  PROFILE_POOL,
  allocationCapacity,
  allocationPool,
  canEditAllocation,
  clampPercent,
  copyAllocation,
  memberTotal,
  mergeAzureMembers,
  previousSprintKey,
  removeMember,
  setPercent,
  type ProductBugs,
  type TeamMember
} from './planning-allocation'

const team: TeamMember[] = [
  { id: 'caio', name: 'Caio', discipline: 'backend' },
  { id: 'duda', name: 'Duda', discipline: 'frontend' },
  { id: 'elis', name: 'Elis', discipline: 'frontend' },
  { id: 'fabio', name: 'Fabio', discipline: 'backend' },
  { id: 'novo', name: 'Pessoa nova', discipline: null }
]

const allocation = {
  caio: { loja: 100 },
  duda: { app: 50 },
  elis: { loja: 50 },
  fabio: { app: 50, loja: 50 },
  novo: { loja: 100 }
}

const bugs: Record<string, ProductBugs> = {
  loja: { frontBugPercent: 30, backBugPercent: 30 },
  app: { frontBugPercent: 20, backBugPercent: 40 }
}

function capacity(productIds: string[]): ReturnType<typeof allocationCapacity> {
  return allocationCapacity({
    team,
    allocation,
    productIds,
    bugs: (id) => bugs[id],
    sprintDays: 10,
    productiveHoursPerDay: 6
  })
}

describe('allocationCapacity (RN-PLN-15)', () => {
  it('o Produto conta só as pessoas alocadas nele, com o % de bugs dele', () => {
    const loja = capacity(['loja'])
    // Caio 100% + Fabio 50% = 1,5 de backend; 60 h por pessoa, 30% de bugs.
    expect(loja.backend).toEqual({ people: 1.5, hours: 63, bugPercent: 30 })
    expect(loja.frontend).toEqual({ people: 0.5, hours: 21, bugPercent: 30 })
  })

  it('pessoa sem disciplina não conta (RN-PLN-27)', () => {
    // "novo" tem 100% na Loja, mas ainda sem disciplina.
    expect(capacity(['loja']).frontend.people).toBe(0.5)
  })

  it('a Squad soma os Produtos e mostra a reserva média ponderada pelas horas', () => {
    const squad = capacity(['loja', 'app'])
    // Backend: Loja 1,5 pessoa a 30%, App 0,5 a 40%: 63 h + 18 h = 81 h de 120 h brutas.
    expect(squad.backend.people).toBe(2)
    expect(squad.backend.hours).toBeCloseTo(81)
    expect(squad.backend.bugPercent).toBeCloseTo(32.5)
    expect(squad.products.map((p) => p.productId)).toEqual(['loja', 'app'])
  })

  it('sem ninguém alocado, a Squad não tem reserva a mostrar; o Produto mostra a dele', () => {
    const empty = allocationCapacity({
      team,
      allocation: {},
      productIds: ['loja', 'app'],
      bugs: (id) => bugs[id],
      sprintDays: 10,
      productiveHoursPerDay: 6
    })
    expect(empty.frontend).toEqual({ people: 0, hours: 0, bugPercent: null })
    expect(
      allocationCapacity({
        team,
        allocation: {},
        productIds: ['app'],
        bugs: (id) => bugs[id],
        sprintDays: 10,
        productiveHoursPerDay: 6
      }).backend.bugPercent
    ).toBe(40)
  })
})

describe('time da Squad (RN-PLN-27)', () => {
  it('buscar no Azure só acrescenta, sem disciplina, e mantém quem já está', () => {
    const merged = mergeAzureMembers(team, [
      { id: 'caio', name: 'Caio Outro Nome' },
      { id: 'marina', name: 'Marina' }
    ])
    expect(merged).toHaveLength(team.length + 1)
    expect(merged.find((m) => m.id === 'caio')).toEqual(team[0])
    expect(merged.at(-1)).toEqual({ id: 'marina', name: 'Marina', discipline: null })
  })

  it('remover tira a pessoa do time e de todas as sprints', () => {
    const result = removeMember(team, { s1: allocation, s2: { caio: { loja: 20 } } }, 'caio')
    expect(result.team.some((m) => m.id === 'caio')).toBe(false)
    expect(result.book.s1.caio).toBeUndefined()
    expect(result.book.s2).toEqual({})
  })
})

describe('alocação por sprint (RN-PLN-28)', () => {
  it('percentual é inteiro de 0 a 100, e 0 sai da tabela', () => {
    expect(clampPercent(140)).toBe(100)
    expect(clampPercent(-5)).toBe(0)
    expect(clampPercent(Number.NaN)).toBe(0)
    expect(setPercent(allocation, 'fabio', 'app', 0).fabio).toEqual({ loja: 50 })
    expect(setPercent({}, 'fabio', 'app', 33.4)).toEqual({ fabio: { app: 33 } })
  })

  it('a soma da pessoa pode passar de 100% e ficar abaixo dele', () => {
    expect(memberTotal(allocation, 'fabio', ['loja', 'app'])).toBe(100)
    expect(memberTotal(allocation, 'duda', ['loja', 'app'])).toBe(50)
    expect(memberTotal(setPercent(allocation, 'fabio', 'app', 80), 'fabio', ['loja', 'app'])).toBe(
      130
    )
  })

  it('copiar vem da sprint mais recente, anterior a esta, que tem alocação', () => {
    const book = {
      '2026-09-07_2026-09-18': {},
      '2026-09-21_2026-10-02': allocation,
      '2026-10-19_2026-10-30': {}
    }
    expect(previousSprintKey(book, '2026-10-05_2026-10-16')).toBe('2026-09-21_2026-10-02')
    expect(previousSprintKey(book, '2026-09-07_2026-09-18')).toBeNull()
  })

  it('a cópia leva os percentuais de quem ainda está no time, e é independente', () => {
    const book = copyAllocation({ a: allocation }, 'a', 'b', team.slice(0, 2))
    expect(book.b).toEqual({ caio: { loja: 100 }, duda: { app: 50 } })
    book.b.caio.loja = 10
    expect(allocation.caio.loja).toBe(100)
  })
})

describe('onde se edita (RN-PLN-22)', () => {
  const config = {
    products: [
      { id: 'loja', cadence: 'sprints' as const },
      { id: 'app', cadence: 'sprints' as const },
      { id: 'backoffice', cadence: 'continuous' as const }
    ]
  } as Parameters<typeof allocationPool>[0]

  it('com Squad inteira, só nela', () => {
    const pool = allocationPool(config, { id: 'digital', products: ['loja', 'app'] })
    expect(pool).toEqual({ id: 'digital', productIds: ['loja', 'app'], wholeId: 'digital' })
    expect(canEditAllocation(pool, 'digital')).toBe(true)
    expect(canEditAllocation(pool, 'loja')).toBe(false)
  })

  it('Squad de um Produto e Perfil sem Squads editam em cada visão', () => {
    const solo = allocationPool(config, { id: 'parceiros', products: ['loja'] })
    expect(solo.wholeId).toBeNull()
    expect(canEditAllocation(solo, 'loja')).toBe(true)

    const profile = allocationPool(config, null)
    expect(profile).toEqual({ id: PROFILE_POOL, productIds: ['loja', 'app'], wholeId: null })
    expect(canEditAllocation(profile, 'app')).toBe(true)
  })
})
