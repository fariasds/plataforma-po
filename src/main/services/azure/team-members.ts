import type { TeamMemberRef } from '@shared/dashboards'
import { fetchAvatarByDescriptor, fetchAzure, fetchAzureAvatar } from './client'
import { activeScope } from './scope'

/**
 * Membros dos times do Azure dos Produtos de uma seleção, para o PO escolher quem
 * entra no time da Squad no Planning (RN-PLN-27). Só GET, no escopo "Project and
 * Team → Read", que o PAT já tem para a descoberta. As fotos usam o Graph, como na
 * Daily.
 *
 * - https://learn.microsoft.com/rest/api/azure/devops/core/teams/get-team-members-with-extended-properties?view=azure-devops-rest-7.1
 * - https://learn.microsoft.com/rest/api/azure/devops/core/projects/get?view=azure-devops-rest-7.1
 */

const API = 'api-version=7.1'
const PAGE = 100
const segment = encodeURIComponent

interface TeamMember {
  identity?: {
    id?: string
    displayName?: string
    /** Grupo de segurança dentro do time: não é uma pessoa. */
    isContainer?: boolean
    descriptor?: string
    imageUrl?: string
    _links?: { avatar?: { href?: string } }
  }
}

interface ListedMember extends TeamMemberRef {
  descriptor: string | null
  avatarUrl: string | null
}

async function defaultTeam(project: string): Promise<string | null> {
  const detail = await fetchAzure<{ defaultTeam?: { name?: string } }>(
    `/_apis/projects/${segment(project)}?${API}`
  )
  return detail.defaultTeam?.name ?? null
}

async function teamMembers(project: string, team: string): Promise<TeamMember[]> {
  const all: TeamMember[] = []
  for (let skip = 0; ; skip += PAGE) {
    const { value } = await fetchAzure<{ value: TeamMember[] }>(
      `/_apis/projects/${segment(project)}/teams/${segment(team)}/members?${API}&$top=${PAGE}&$skip=${skip}`
    )
    all.push(...value)
    if (value.length < PAGE) return all
  }
}

async function listMembers(selectionId: string): Promise<ListedMember[]> {
  const products = activeScope(selectionId).products.filter((p) => p.cadence === 'sprints')

  // Produtos do mesmo time não pedem a lista duas vezes.
  const teams = new Map<string, { project: string; team: string }>()
  for (const product of products) {
    const team = product.team ?? (await defaultTeam(product.project))
    if (!team) continue
    teams.set(`${product.project.toLowerCase()}|${team.toLowerCase()}`, {
      project: product.project,
      team
    })
  }

  const byId = new Map<string, ListedMember>()
  for (const { project, team } of teams.values()) {
    for (const { identity } of await teamMembers(project, team)) {
      if (!identity?.id || !identity.displayName || identity.isContainer) continue
      byId.set(identity.id, {
        id: identity.id,
        name: identity.displayName,
        descriptor: identity.descriptor ?? null,
        avatarUrl: identity._links?.avatar?.href ?? identity.imageUrl ?? null
      })
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

/** A lista em que o PO escolhe quem entra no time: só ID e nome, nunca e-mail. */
export async function getTeamMembers(selectionId: string): Promise<TeamMemberRef[]> {
  return (await listMembers(selectionId)).map(({ id, name }) => ({ id, name }))
}

/**
 * Fotos de quem já está no time, embutidas como data URI. Pede só as dos IDs
 * dados: o time do Azure pode ter centenas de pessoas. Sem foto, `null`, e a tela
 * mostra as iniciais.
 */
export async function getTeamAvatars(
  selectionId: string,
  memberIds: string[]
): Promise<Record<string, string | null>> {
  const wanted = new Set(memberIds)
  const avatars: Record<string, string | null> = {}
  for (const member of await listMembers(selectionId)) {
    if (!wanted.has(member.id)) continue
    avatars[member.id] = member.descriptor
      ? await fetchAvatarByDescriptor(member.descriptor)
      : member.avatarUrl
        ? await fetchAzureAvatar(member.avatarUrl)
        : null
  }
  return avatars
}
