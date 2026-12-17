import { Avatar } from 'antd'
// Mesma paleta do menu de usuário, para a mesma pessoa ter sempre a mesma cor.
import { AVATAR_COLORS } from '../theme'

function colorFor(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

interface Props {
  name: string
  /** O que fixa a cor; por padrão, o nome. */
  seed?: string
  /** Foto já embutida como data URI; sem ela, as iniciais. */
  avatar?: string | null
  size?: number
}

/**
 * Foto de uma pessoa do Azure. Quando o Azure não devolve a imagem (falta de
 * escopo no token, por exemplo), cai para as iniciais numa cor derivada do nome,
 * em vez de deixar um vazio.
 */
export function PersonAvatar({ name, seed, avatar, size = 20 }: Props): React.JSX.Element {
  return (
    <Avatar
      size={size}
      src={avatar ?? undefined}
      style={{
        background: colorFor(seed || name),
        fontSize: size >= 28 ? 12 : 10,
        flex: 'none'
      }}
    >
      {initialsFor(name)}
    </Avatar>
  )
}
