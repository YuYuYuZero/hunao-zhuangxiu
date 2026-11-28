// 教学关的一句话提示（仅教学关使用；正式关默认画面保持安静）。纯逻辑。
export function tutorialHint(state, held, roller) {
  if (held?.kind === 'trash') return '把旧物搬出门，放进回收车车尾';
  if (held?.kind === 'material') return '搬回屋里，放到木托盘上';
  if (held?.kind === 'furniture') return '搬到墙前的落点，放下就会对齐';
  if (state.trash.some((t) => t.state === 'loose')) return '走到旧物旁拿起，搬出门装车';
  const room = state.rooms[0];
  const st = state.roomStatus(room.id);
  const wall = st.walls[0];
  if (wall && wall.done < wall.total) {
    const stock = state.roomStock(room.id, wall.style);
    if (roller.color === wall.style && roller.units > 0) return '面对墙，按住刷墙；滚筒刷完会停';
    if (stock > 0) return '靠近漆桶蘸漆，滚筒一次能刷 3 块';
    return '出门到材料架，按图纸选墙漆';
  }
  if (st.furniture.done < st.furniture.total) return '把矮柜搬到墙前的落点放下';
  return null;
}
