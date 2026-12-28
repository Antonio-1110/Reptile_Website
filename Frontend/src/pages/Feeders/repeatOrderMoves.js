// Which buttons each side gets, matching MOVES in backend/feeders/views.py.
export function movesFor(order) {
  const seller = order.role === 'seller';
  switch (order.status) {
    case 'requested': return seller ? ['accept', 'decline'] : ['cancel'];
    case 'active': return ['skip', 'pause', 'cancel'];
    case 'paused': return ['resume', 'cancel'];
    default: return [];
  }
}
