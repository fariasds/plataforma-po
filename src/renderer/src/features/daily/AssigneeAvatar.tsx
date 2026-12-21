import { Avatar, Tooltip } from 'antd'
import { UserOutlined } from '@ant-design/icons'
import type { DailyAssignee } from '@shared/dashboards'
import { PersonAvatar } from '../../components/PersonAvatar'
import { NEUTRA } from '../../theme'
import { t } from '../../i18n'

interface Props {
  assignee: DailyAssignee | null
  size?: number
}

/** Foto do responsável, ou as iniciais quando o Azure não devolve a imagem. */
export function AssigneeAvatar({ assignee, size = 20 }: Props): React.JSX.Element {
  if (!assignee) {
    return (
      <Tooltip title={t('common.unassigned')}>
        <Avatar size={size} icon={<UserOutlined />} style={{ background: NEUTRA[300] }} />
      </Tooltip>
    )
  }

  return (
    <Tooltip title={assignee.displayName}>
      <PersonAvatar
        name={assignee.displayName}
        seed={assignee.uniqueName}
        avatar={assignee.avatar}
        size={size}
      />
    </Tooltip>
  )
}
