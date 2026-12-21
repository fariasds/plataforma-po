/**
 * Chaves dos Dados de trabalho do Planning (RN-PLN-07, RN-PLN-12, RN-PLN-16,
 * RN-PLN-20, RN-PLN-26, RN-PLN-27, RN-PLN-28). Usam o ID do Produto e a chave da Sprint unificada, nunca nomes
 * (RN-CFG-08). Moram no `shared` porque o main também lê os remanescentes ao
 * montar o pedido do objetivo da sprint.
 */

/** O alfabeto da chave é fechado (`[a-z0-9:_-]`); a chave da sprint já cabe nele. */
function keyPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]/g, '-')
}

export const planningKeys = {
  unchecked: (sprintKey: string): string => `planning:unchecked:${keyPart(sprintKey)}`,
  manual: (productId: string, sprintKey: string): string =>
    `planning:manual:${keyPart(productId)}:${keyPart(sprintKey)}`,
  /** Itens com desenvolvimento antecipado, por Produto e sprint (RN-PLN-26). */
  anticipated: (productId: string, sprintKey: string): string =>
    `planning:anticipated:${keyPart(productId)}:${keyPart(sprintKey)}`,
  /** Objetivo da sprint, por Produto ou Grupo selecionado. */
  goal: (selectionId: string, sprintKey: string): string =>
    `planning:goal:${keyPart(selectionId)}:${keyPart(sprintKey)}`,
  /** Capacidade do Perfil inteiro: a de quem não tem Squads, e o ponto de partida de cada Squad. */
  capacity: 'planning:capacity',
  /** Capacidade de uma Squad (RN-PLN-22): hoje, os dias da sprint. */
  squadCapacity: (squadId: string): string => `planning:capacity:${keyPart(squadId)}`,
  /** Time da Squad, ou do Perfil sem Squads (RN-PLN-27). */
  team: (poolId: string): string => `planning:team:${keyPart(poolId)}`,
  /**
   * Alocação da Squad, todas as sprints numa chave só, pela chave da sprint
   * (RN-PLN-28): copiar da sprint anterior precisa achar a mais recente que tem uma.
   */
  allocation: (poolId: string): string => `planning:allocation:${keyPart(poolId)}`,
  /** % de bugs de um Produto, válido para todas as sprints (RN-PLN-16). */
  bugs: (productId: string): string => `planning:bugs:${keyPart(productId)}`
}
