/** Fresh workshop rights and the exact raised-hand identity are required. */
export async function completeHand(clients, actor, input, authorize, stopped) {
  const access = await authorize(actor);
  if (stopped() || actor.readyState !== 1) return { status: "unavailable" };
  if (
    !access ||
    !(
      access.capabilities?.workshop ?? ["owner", "editor"].includes(access.role)
    )
  )
    return { status: "forbidden" };
  const target = [...clients].find(
    (client) =>
      client.boardId === actor.boardId &&
      client.readyState === 1 &&
      client.presence?.id === input.peerId &&
      client.hand?.id === input.handId,
  );
  if (!target) return { status: "stale" };
  target.hand = null;
  return { status: "completed", target };
}
