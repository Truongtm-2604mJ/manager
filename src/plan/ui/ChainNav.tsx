import { t, type MessageKey } from '../../core/i18n/i18n';
import { navigate } from '../../core/ui/router';
import { todayYmd } from '../../core/util/date';
import { chainOf, childrenOf, type ChainNode, type ChainTable } from '../service/chain';
import { usePlan } from './plan-context';

/** Đường dẫn của một nút; `null` khi thiếu dữ liệu để dựng (ví dụ cha đã xóa). */
export function chainPath(node: ChainNode, today: string): string | null {
  switch (node.table) {
    case 'areas':
      return '/plan/life';
    case 'longGoals':
      return `/plan/longgoal/${node.id}`;
    case 'goals':
      return `/plan/goal/${node.id}`;
    case 'tactics':
      return `/plan/tactic/${node.id}`;
    case 'weekTasks':
      return node.cycleId && node.week ? `/plan/week/${node.cycleId}/${node.week}` : null;
    default:
      if (!node.date) return null;
      return node.date === today ? '/plan/today' : `/plan/day/${node.date}/plan`;
  }
}

const KIND: Record<ChainTable, MessageKey> = {
  areas: 'plan.chain.area',
  longGoals: 'plan.chain.longGoal',
  goals: 'plan.chain.goal',
  tactics: 'plan.chain.tactic',
  weekTasks: 'plan.chain.weekTask',
  dayTasks: 'plan.chain.dayTask',
};

function Links({ nodes, label, today }: { nodes: ChainNode[]; label: string; today: string }) {
  if (nodes.length === 0) return null;
  return (
    <nav class="chain-nav" aria-label={label}>
      <ul>
        {nodes.map((n) => {
          const path = chainPath(n, today);
          const text = n.name || t('plan.today.untitled');
          return (
            <li key={`${n.table}:${n.id}`}>
              <span class="chain-kind">{t(KIND[n.table])}:</span>
              {path ? (
                <a
                  class="chain-link"
                  href={`#${path}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(path);
                  }}
                >
                  {text}
                </a>
              ) : (
                text
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Đi lên (cha) và đi xuống (con trực tiếp) trong chuỗi mục tiêu, mỗi cấp một chạm. */
export function ChainNav({ table, id }: { table: ChainTable; id: string }) {
  const { ctx } = usePlan();
  const today = todayYmd(ctx.now());
  return (
    <>
      <Links nodes={chainOf(ctx, table, id)} label={t('plan.chain.up')} today={today} />
      <Links nodes={childrenOf(ctx, table, id)} label={t('plan.chain.down')} today={today} />
    </>
  );
}
