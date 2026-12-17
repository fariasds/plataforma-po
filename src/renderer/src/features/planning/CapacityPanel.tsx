import { ArrowRightOutlined } from '@ant-design/icons'
import {
  Button,
  Card,
  Col,
  Flex,
  Input,
  InputNumber,
  Progress,
  Row,
  Table,
  Tag,
  Typography
} from 'antd'
import { HelpTip } from '../../components/HelpTip'
import { PersonAvatar } from '../../components/PersonAvatar'
import { formatHours, formatNumber, t } from '../../i18n'
import { MONO_FONT, NEUTRA, STATUS } from '../../theme'
import { AllocationTable } from './AllocationTable'
import type { ProductCapacity } from './planning-allocation'
import { capacityRatio, capacityStatus } from './planning-rules'
import type { PlanningPool } from './planning-work-data'

const { Text } = Typography

type Measured = 'frontend' | 'backend'

export interface PanelProduct {
  id: string
  name: string
  color: string
}

/** Situação da capacidade; sem alocação na sprint, cinza: não há o que medir (RN-PLN-28). */
function tone(
  allocated: number,
  capacity: number,
  hasAllocation: boolean
): {
  color: (typeof STATUS)[keyof typeof STATUS]
  label: string
  ratio: number
} {
  if (!hasAllocation) return { color: STATUS.neutral, label: t('planning.capacityNone'), ratio: 0 }
  const ratio = capacityRatio(allocated, capacity)
  const status = capacityStatus(ratio)
  return {
    color: { ok: STATUS.ok, warning: STATUS.warning, over: STATUS.danger }[status],
    label: {
      ok: t('planning.capacityWithin'),
      warning: t('planning.capacityAtLimit'),
      over: t('planning.capacityOver')
    }[status],
    ratio
  }
}

function StatusTag({
  allocated,
  capacity,
  hasAllocation,
  showPercent
}: {
  allocated: number
  capacity: number
  hasAllocation: boolean
  showPercent: boolean
}): React.JSX.Element {
  const { color, label, ratio } = tone(allocated, capacity, hasAllocation)
  return (
    <Tag
      variant="filled"
      style={{ background: color.bg, color: color.text, fontWeight: 600, marginInlineEnd: 0 }}
    >
      {label}
      {showPercent && hasAllocation && ` · ${Math.round(ratio * 100)}%`}
    </Tag>
  )
}

function CapacityIndicator({
  label,
  allocated,
  capacity,
  hasAllocation
}: {
  label: string
  allocated: number
  capacity: number
  hasAllocation: boolean
}): React.JSX.Element {
  const { color, ratio } = tone(allocated, capacity, hasAllocation)
  return (
    <Flex vertical gap={8}>
      <Flex align="baseline" justify="space-between" gap={12} wrap>
        <Text strong>{label}</Text>
        <Text type="secondary">
          <Text strong>{formatHours(allocated)}</Text> /{' '}
          {hasAllocation ? formatHours(capacity) : '—'}
        </Text>
      </Flex>
      <Progress
        percent={Math.min(ratio * 100, 100)}
        strokeColor={color.solid}
        showInfo={false}
        size={{ height: 12 }}
      />
      <div>
        <StatusTag
          allocated={allocated}
          capacity={capacity}
          hasAllocation={hasAllocation}
          showPercent
        />
      </div>
    </Flex>
  )
}

/** Campo calculado: aparece como os demais, bloqueado (RN-PLN-16). */
function ReadOnlyField({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <Col flex="1 1 140px">
      <Text type="secondary">{label}</Text>
      <Input disabled value={value} style={{ fontFamily: MONO_FONT }} />
    </Col>
  )
}

function PercentField({
  label,
  value,
  onChange
}: {
  label: string
  value: number
  onChange: (value: number) => void
}): React.JSX.Element {
  return (
    <Col flex="1 1 140px">
      <Text type="secondary">{label}</Text>
      <InputNumber
        style={{ width: '100%' }}
        min={0}
        max={100}
        suffix="%"
        value={value}
        onChange={(v) => onChange(v ?? 0)}
      />
    </Col>
  )
}

const people = (n: number): string => formatNumber(n, 1)
const percent = (n: number | null): string =>
  n === null ? '—' : formatNumber(n, n % 1 === 0 ? 0 : 1)

interface Props {
  state: PlanningPool
  selectionId: string
  /** Produtos da seleção, na ordem da Configuração. */
  products: PanelProduct[]
  title: string
  sprintName: string
  previousName: string | null
  /** Horas alocadas pelos itens marcados, por Produto. */
  allocatedByProduct: ReadonlyMap<string, Record<Measured, number>>
  showFront: boolean
  showBack: boolean
  /** Leva à visão onde a alocação se edita; ausente quando ela é esta. */
  onOpenWhole?: () => void
}

/**
 * Capacidade da sprint pela alocação do time (RN-PLN-15, RN-PLN-16, RN-PLN-22,
 * RN-PLN-28, RN-PLN-29).
 */
export function CapacityPanel({
  state,
  selectionId,
  products,
  title,
  sprintName,
  previousName,
  allocatedByProduct,
  showFront,
  showBack,
  onOpenWhole
}: Props): React.JSX.Element {
  const { capacity, editable, allocation, team } = state
  const hasAllocation = allocation !== null
  const single = products.length === 1 ? products[0] : null

  const allocated = (key: Measured): number =>
    products.reduce((sum, p) => sum + (allocatedByProduct.get(p.id)?.[key] ?? 0), 0)

  const bugField = (key: Measured): React.JSX.Element =>
    single ? (
      <PercentField
        label={key === 'frontend' ? t('planning.frontBugPercent') : t('planning.backBugPercent')}
        value={
          key === 'frontend'
            ? state.bugsOf(single.id).frontBugPercent
            : state.bugsOf(single.id).backBugPercent
        }
        onChange={(value) =>
          state.setBugs(
            single.id,
            key === 'frontend' ? { frontBugPercent: value } : { backBugPercent: value }
          )
        }
      />
    ) : (
      <ReadOnlyField
        label={key === 'frontend' ? t('planning.frontBugPercent') : t('planning.backBugPercent')}
        value={`${percent(capacity[key].bugPercent)}%`}
      />
    )

  const here = single
    ? team.filter((m) => (allocation?.[m.id]?.[single.id] ?? 0) > 0 && m.discipline !== null)
    : []

  return (
    <Card title={title} extra={<HelpTip rule="RN-PLN-15" />}>
      <Flex vertical gap={24}>
        <Row gutter={[16, 20]}>
          {showFront && (
            <>
              <ReadOnlyField
                label={t('planning.frontDevs')}
                value={people(capacity.frontend.people)}
              />
              {bugField('frontend')}
            </>
          )}
          {showBack && (
            <>
              <ReadOnlyField
                label={t('planning.backDevs')}
                value={people(capacity.backend.people)}
              />
              {bugField('backend')}
            </>
          )}
          {editable && (
            <Col flex="1 1 140px">
              <Text type="secondary">{t('planning.sprintDays')}</Text>
              <InputNumber
                style={{ width: '100%' }}
                min={1}
                max={30}
                value={state.sprintDays}
                onChange={(value) => state.setDays(value ?? 1)}
              />
            </Col>
          )}
        </Row>

        {editable ? (
          <AllocationTable
            state={state}
            selectionId={selectionId}
            products={products}
            sprintName={sprintName}
            previousName={previousName}
          />
        ) : (
          single && (
            <Flex vertical gap={8}>
              <Flex align="center" justify="space-between" gap={12} wrap>
                <Text type="secondary">
                  {t('planning.allocation.whoIsHere', { product: single.name })}
                </Text>
                {onOpenWhole && (
                  <Button
                    type="link"
                    style={{ padding: 0 }}
                    icon={<ArrowRightOutlined />}
                    iconPlacement="end"
                    onClick={onOpenWhole}
                  >
                    {hasAllocation
                      ? t('planning.allocation.editInWhole')
                      : t('planning.allocation.buildInWhole')}
                  </Button>
                )}
              </Flex>
              <Flex gap={8} wrap>
                {!hasAllocation ? (
                  <Text type="secondary">
                    {t('planning.allocation.notYet', { sprint: sprintName })}
                  </Text>
                ) : here.length === 0 ? (
                  <Text type="secondary">{t('planning.allocation.nobodyHere')}</Text>
                ) : (
                  here.map((member) => (
                    <Tag
                      key={member.id}
                      style={{
                        marginInlineEnd: 0,
                        padding: '2px 10px 2px 3px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6
                      }}
                    >
                      <PersonAvatar
                        name={member.name}
                        seed={member.id}
                        avatar={state.avatars[member.id]}
                        size={20}
                      />
                      {member.name} · {member.discipline && t(`disciplines.${member.discipline}`)} ·{' '}
                      <span style={{ fontFamily: MONO_FONT, fontWeight: 600 }}>
                        {allocation?.[member.id]?.[single.id]}%
                      </span>
                    </Tag>
                  ))
                )}
              </Flex>
            </Flex>
          )
        )}

        {!editable && !single && onOpenWhole && (
          <Button
            type="link"
            style={{ padding: 0, alignSelf: 'flex-start' }}
            icon={<ArrowRightOutlined />}
            iconPlacement="end"
            onClick={onOpenWhole}
          >
            {t('planning.allocation.editInWhole')}
          </Button>
        )}

        <Row gutter={[16, 20]}>
          {showFront && (
            <Col xs={24} md={showBack ? 12 : 24}>
              <CapacityIndicator
                label={t('disciplines.frontend')}
                allocated={allocated('frontend')}
                capacity={capacity.frontend.hours}
                hasAllocation={hasAllocation}
              />
            </Col>
          )}
          {showBack && (
            <Col xs={24} md={showFront ? 12 : 24}>
              <CapacityIndicator
                label={t('disciplines.backend')}
                allocated={allocated('backend')}
                capacity={capacity.backend.hours}
                hasAllocation={hasAllocation}
              />
            </Col>
          )}
        </Row>

        {products.length > 1 && (
          <Flex vertical gap={8}>
            <div>
              <Text strong>{t('planning.allocation.byProduct')}</Text>
              <br />
              <Text type="secondary" style={{ fontSize: 13 }}>
                {t('planning.allocation.byProductHint')}
              </Text>
            </div>
            <Table<ProductCapacity>
              size="small"
              rowKey="productId"
              pagination={false}
              dataSource={capacity.products}
              columns={[
                {
                  title: t('common.product'),
                  render: (_, row) => {
                    const product = products.find((p) => p.id === row.productId)
                    return (
                      <Flex vertical>
                        <Flex align="center" gap={7}>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: product?.color ?? NEUTRA[400]
                            }}
                          />
                          {product?.name ?? row.productId}
                        </Flex>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {t('planning.allocation.bugsOf', {
                            front: percent(row.frontend.bugPercent),
                            back: percent(row.backend.bugPercent)
                          })}
                        </Text>
                      </Flex>
                    )
                  }
                },
                ...(['frontend', 'backend'] as const)
                  .filter((key) => (key === 'frontend' ? showFront : showBack))
                  .map((key) => ({
                    key,
                    title: t(`disciplines.${key}`),
                    render: (_: unknown, row: ProductCapacity) => {
                      const done = allocatedByProduct.get(row.productId)?.[key] ?? 0
                      return (
                        <Flex align="center" gap={10} wrap>
                          <Text style={{ fontFamily: MONO_FONT }}>
                            {formatHours(done)} /{' '}
                            {hasAllocation ? formatHours(row[key].hours) : '—'}
                          </Text>
                          <StatusTag
                            allocated={done}
                            capacity={row[key].hours}
                            hasAllocation={hasAllocation}
                            showPercent={false}
                          />
                        </Flex>
                      )
                    }
                  }))
              ]}
            />
          </Flex>
        )}
      </Flex>
    </Card>
  )
}
