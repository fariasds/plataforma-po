import { Button, Flex, InputNumber, Popconfirm, Select, Table, Tag, Typography } from 'antd'
import { CopyOutlined, DeleteOutlined } from '@ant-design/icons'
import { HelpTip } from '../../components/HelpTip'
import { PersonAvatar } from '../../components/PersonAvatar'
import { t } from '../../i18n'
import { MONO_FONT, NEUTRA, STATUS } from '../../theme'
import { MemberPicker } from './MemberPicker'
import {
  memberTotal,
  setDiscipline,
  setPercent,
  type MemberDiscipline,
  type TeamMember
} from './planning-allocation'
import type { PlanningPool } from './planning-work-data'

const { Text } = Typography

const DISCIPLINE_OPTIONS: Array<{ value: MemberDiscipline; label: string }> = [
  { value: 'frontend', label: t('disciplines.frontend') },
  { value: 'backend', label: t('disciplines.backend') },
  { value: 'qa', label: t('disciplines.qa') }
]

interface Props {
  state: PlanningPool
  selectionId: string
  /** Colunas: os Produtos da seleção, na ordem da Configuração. */
  products: Array<{ id: string; name: string; color: string }>
  sprintName: string
  previousName: string | null
}

/**
 * Time e alocação da sprint (RN-PLN-27, RN-PLN-28). Só aparece onde a alocação se
 * edita (RN-PLN-22).
 */
export function AllocationTable({
  state,
  selectionId,
  products,
  sprintName,
  previousName
}: Props): React.JSX.Element {
  const { team, allocation, pool } = state

  const header = (
    <Flex align="flex-start" justify="space-between" gap={12} wrap>
      <div>
        <Flex align="center" gap={8}>
          <Text strong>{t('planning.allocation.title', { sprint: sprintName })}</Text>
          <HelpTip rule="RN-PLN-28" />
        </Flex>
        <Text type="secondary" style={{ fontSize: 13 }}>
          {t('planning.allocation.hint')}
        </Text>
      </div>
      {allocation && (
        <Flex gap={8} wrap>
          {previousName && (
            <Popconfirm
              title={t('planning.allocation.recopyConfirm', { sprint: previousName })}
              okText={t('planning.allocation.recopyOk')}
              onConfirm={state.copyPrevious}
            >
              <Button size="small" icon={<CopyOutlined />}>
                {t('planning.allocation.recopy', { sprint: previousName })}
              </Button>
            </Popconfirm>
          )}
          <MemberPicker selectionId={selectionId} team={team} onChange={state.saveTeam} />
        </Flex>
      )}
    </Flex>
  )

  if (!allocation) {
    return (
      <Flex vertical gap={12}>
        {header}
        <Flex
          vertical
          align="center"
          gap={8}
          style={{
            border: `1px dashed ${NEUTRA[300]}`,
            borderRadius: 14,
            padding: 28,
            textAlign: 'center'
          }}
        >
          <Text strong>{t('planning.allocation.emptyTitle', { sprint: sprintName })}</Text>
          <Text type="secondary">{t('planning.allocation.emptyText')}</Text>
          <Flex gap={8} style={{ marginTop: 4 }}>
            {previousName && (
              <Button type="primary" icon={<CopyOutlined />} onClick={state.copyPrevious}>
                {t('planning.allocation.copyPrevious', { sprint: previousName })}
              </Button>
            )}
            <Button onClick={state.startEmpty}>{t('planning.allocation.startEmpty')}</Button>
          </Flex>
        </Flex>
      </Flex>
    )
  }

  return (
    <Flex vertical gap={12}>
      {header}
      <Table<TeamMember>
        size="small"
        rowKey="id"
        dataSource={team}
        pagination={false}
        locale={{ emptyText: t('planning.allocation.noTeam') }}
        columns={[
          {
            title: t('planning.allocation.member'),
            render: (_, member) => (
              <Flex align="center" gap={8}>
                <PersonAvatar
                  name={member.name}
                  seed={member.id}
                  avatar={state.avatars[member.id]}
                  size={24}
                />
                {member.name}
              </Flex>
            )
          },
          {
            title: t('planning.allocation.discipline'),
            width: 150,
            render: (_, member) => (
              <Select<MemberDiscipline>
                size="small"
                style={{ width: '100%' }}
                placeholder={t('planning.allocation.disciplinePlaceholder')}
                value={member.discipline ?? undefined}
                options={DISCIPLINE_OPTIONS}
                onChange={(value) => state.saveTeam(setDiscipline(team, member.id, value))}
              />
            )
          },
          ...products.map((product) => ({
            key: product.id,
            title: (
              <Flex align="center" gap={6} justify="flex-end">
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: product.color,
                    flex: 'none'
                  }}
                />
                {product.name}
              </Flex>
            ),
            width: 120,
            align: 'right' as const,
            render: (_: unknown, member: TeamMember) => (
              <InputNumber
                size="small"
                min={0}
                max={100}
                step={5}
                suffix="%"
                placeholder="—"
                style={{ width: 96, fontFamily: MONO_FONT }}
                value={allocation[member.id]?.[product.id] ?? null}
                onChange={(value) =>
                  state.saveAllocation(setPercent(allocation, member.id, product.id, value ?? 0))
                }
              />
            )
          })),
          {
            title: t('planning.allocation.inSprint'),
            width: 110,
            align: 'right',
            render: (_, member) => {
              // A soma é em todos os Produtos da Squad, não só nos da coluna.
              const total = memberTotal(allocation, member.id, pool.productIds)
              const tone = total > 100 ? STATUS.warning : STATUS.neutral
              return (
                <Tag
                  variant="filled"
                  style={{
                    fontFamily: MONO_FONT,
                    marginInlineEnd: 0,
                    background: tone.bg,
                    color: tone.text
                  }}
                >
                  {total}%
                </Tag>
              )
            }
          },
          {
            title: '',
            width: 44,
            render: (_, member) => (
              <Popconfirm
                title={t('planning.allocation.removeConfirm', { name: member.name })}
                onConfirm={() => state.removeMember(member.id)}
              >
                <Button
                  type="text"
                  danger
                  size="small"
                  aria-label={t('planning.allocation.remove')}
                  icon={<DeleteOutlined />}
                />
              </Popconfirm>
            )
          }
        ]}
      />
    </Flex>
  )
}
