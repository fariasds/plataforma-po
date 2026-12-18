import { readFileSync } from 'fs'
import { resolve } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configurationSchema, type Configuration } from '@shared/config/schema'

// Membros dos times do Azure para o time da Squad (RN-PLN-27), contra respostas
// fictícias (organização `contoso`). O client é substituído: o teste vê o que o
// serviço pede.

let activeConfig: Configuration | null = null
vi.mock('../../profile/config-loader', () => ({ getActiveConfig: () => activeConfig }))

const fetchAzure = vi.fn<(path: string) => Promise<unknown>>()
const avatarByDescriptor = vi.fn(
  async (descriptor: string) => `data:image/png;base64,${descriptor}`
)
const avatarByUrl = vi.fn(async (url: string) => `data:image/png;base64,${url.split('/').pop()}`)
vi.mock('./client', () => ({
  postAzure: () => Promise.reject(new Error('o serviço não faz POST')),
  fetchAzure: (path: string) => fetchAzure(path),
  fetchAvatarByDescriptor: (descriptor: string) => avatarByDescriptor(descriptor),
  fetchAzureAvatar: (url: string) => avatarByUrl(url)
}))

const { getTeamAvatars, getTeamMembers } = await import('./team-members')

function configWith(
  change: (raw: { products: Array<Record<string, unknown>> }) => void
): Configuration {
  const raw = JSON.parse(readFileSync(resolve('examples/exemplo-scrum.json'), 'utf8'))
  change(raw)
  return configurationSchema.parse(raw)
}

const MEMBERS: Record<string, unknown[]> = {
  'Loja Team': [
    {
      identity: {
        id: 'u-ana',
        displayName: 'Ana Souza',
        uniqueName: 'ana@contoso.example',
        descriptor: 'aad.ana'
      }
    },
    { identity: { id: 'u-bruno', displayName: 'Bruno Lima', uniqueName: 'bruno@contoso.example' } },
    { identity: { id: 'g-devs', displayName: '[Contoso]\\Devs', isContainer: true } }
  ],
  'App Team': [
    { identity: { id: 'u-bruno', displayName: 'Bruno Lima' } },
    {
      identity: {
        id: 'u-carla',
        displayName: 'Carla Dias',
        _links: {
          avatar: {
            href: 'https://dev.azure.com/contoso/_apis/GraphProfile/MemberAvatars/aad.carla'
          }
        }
      }
    }
  ],
  'Contoso Team': [{ identity: { id: 'u-davi', displayName: 'Davi Rocha' } }]
}

beforeEach(() => {
  avatarByDescriptor.mockClear()
  avatarByUrl.mockClear()
  fetchAzure.mockReset()
  fetchAzure.mockImplementation(async (path) => {
    const url = new URL(path, 'https://dev.azure.com')
    const team = url.pathname.match(/\/teams\/([^/]+)\/members$/)
    if (team) {
      const skip = Number(url.searchParams.get('$skip'))
      return { value: skip === 0 ? (MEMBERS[decodeURIComponent(team[1])] ?? []) : [] }
    }
    if (url.pathname === '/_apis/projects/Contoso') return { defaultTeam: { name: 'Contoso Team' } }
    throw new Error(`pedido inesperado: ${path}`)
  })
})

describe('Buscar membros no Azure (RN-PLN-27)', () => {
  it('junta os times dos Produtos sem repetir pessoa e sem grupos', async () => {
    activeConfig = configWith(() => {})
    const members = await getTeamMembers('digital')

    expect(members).toEqual([
      { id: 'u-ana', name: 'Ana Souza' },
      { id: 'u-bruno', name: 'Bruno Lima' },
      { id: 'u-carla', name: 'Carla Dias' }
    ])
    expect(fetchAzure.mock.calls.map(([path]) => path)).toEqual([
      '/_apis/projects/Contoso/teams/Loja%20Team/members?api-version=7.1&$top=100&$skip=0',
      '/_apis/projects/Contoso/teams/App%20Team/members?api-version=7.1&$top=100&$skip=0'
    ])
  })

  it('guarda o id e o nome, nunca o e-mail', async () => {
    activeConfig = configWith(() => {})
    const members = await getTeamMembers('loja')
    expect(JSON.stringify(members)).not.toContain('@')
  })

  it('Produto sem time usa o time padrão do projeto', async () => {
    activeConfig = configWith((raw) => {
      delete raw.products[0].team
    })
    const members = await getTeamMembers('loja')

    expect(members).toEqual([{ id: 'u-davi', name: 'Davi Rocha' }])
    expect(fetchAzure.mock.calls[0][0]).toBe('/_apis/projects/Contoso?api-version=7.1')
  })

  it('dois Produtos no mesmo time pedem a lista uma vez', async () => {
    activeConfig = configWith((raw) => {
      raw.products[1].team = 'loja team'
    })
    await getTeamMembers('digital')
    expect(fetchAzure).toHaveBeenCalledTimes(1)
  })

  it('a lista não traz foto: ela só é buscada para quem já está no time', async () => {
    activeConfig = configWith(() => {})
    await getTeamMembers('digital')
    expect(avatarByDescriptor).not.toHaveBeenCalled()
    expect(avatarByUrl).not.toHaveBeenCalled()
  })
})

describe('Foto de quem está no time (RN-PLN-27)', () => {
  it('busca só as fotos pedidas, pelo descriptor ou pelo link, e não inventa as demais', async () => {
    activeConfig = configWith(() => {})
    const avatars = await getTeamAvatars('digital', ['u-ana', 'u-carla', 'u-bruno', 'manual-x'])

    expect(avatars).toEqual({
      'u-ana': 'data:image/png;base64,aad.ana',
      'u-carla': 'data:image/png;base64,aad.carla',
      'u-bruno': null
    })
    expect(avatarByDescriptor).toHaveBeenCalledTimes(1)
    expect(avatarByUrl).toHaveBeenCalledTimes(1)
  })
})
