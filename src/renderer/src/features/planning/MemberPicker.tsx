import { useState } from 'react'
import { Flex, Select, Typography } from 'antd'
import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { PersonAvatar } from '../../components/PersonAvatar'
import { t } from '../../i18n'
import { useAzureTeamMembers } from '../../ipc/useAzure'
import { addManualMember, mergeAzureMembers, type TeamMember } from './planning-allocation'

const { Text } = Typography

/** Valor da opção "adicionar à mão": não colide com ID do Azure nem com `manual-…`. */
const MANUAL = '__manual__'

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

interface Props {
  selectionId: string
  team: TeamMember[]
  onChange: (team: TeamMember[]) => void
}

/**
 * Campo de busca para pôr uma pessoa no time (RN-PLN-27): lista os membros dos
 * times do Azure que ainda não estão no time e, se o nome digitado não aparece,
 * oferece adicionar à mão. Nada entra sem o PO escolher.
 */
export function MemberPicker({ selectionId, team, onChange }: Props): React.JSX.Element {
  // A lista só é pedida ao Azure quando o PO abre o campo.
  const [opened, setOpened] = useState(false)
  const [search, setSearch] = useState('')
  const members = useAzureTeamMembers(selectionId, opened)

  const onTeam = new Set(team.map((m) => m.id))
  const query = normalize(search.trim())
  const available = (members.data ?? []).filter(
    (m) => !onTeam.has(m.id) && (query === '' || normalize(m.name).includes(query))
  )
  const exact = (members.data ?? []).some((m) => normalize(m.name) === query)
  const typed = search.trim()

  const options = [
    ...available.map((m) => ({
      value: m.id,
      label: (
        <Flex align="center" gap={8}>
          <PersonAvatar name={m.name} seed={m.id} size={20} />
          {m.name}
        </Flex>
      )
    })),
    ...(typed && !exact
      ? [
          {
            value: MANUAL,
            label: (
              <Flex align="center" gap={8}>
                <PlusOutlined />
                {t('planning.allocation.addManual', { name: typed })}
              </Flex>
            )
          }
        ]
      : [])
  ]

  function pick(value: string): void {
    if (value === MANUAL) {
      onChange(addManualMember(team, typed, `manual-${Date.now().toString(36)}`))
    } else {
      const member = members.data?.find((m) => m.id === value)
      if (member) onChange(mergeAzureMembers(team, [member]))
    }
    setSearch('')
  }

  return (
    <Select<string>
      size="small"
      style={{ width: 280 }}
      value={null}
      placeholder={t('planning.allocation.pickPlaceholder')}
      suffixIcon={<SearchOutlined />}
      showSearch={{ searchValue: search, onSearch: setSearch, filterOption: false }}
      loading={members.isFetching}
      options={options}
      onOpenChange={(open) => open && setOpened(true)}
      onFocus={() => setOpened(true)}
      onSelect={pick}
      notFoundContent={
        <Text type="secondary" style={{ fontSize: 13 }}>
          {members.isFetching
            ? t('planning.allocation.pickLoading')
            : members.error
              ? t('planning.allocation.fetchFailed')
              : t('planning.allocation.pickEmpty')}
        </Text>
      }
    />
  )
}
