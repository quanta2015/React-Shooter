import { useEffect, useRef, useState } from 'react';
import PromotionPanel from '@/component/PromotionPanel';
export default function PromotionDrawer({
  source,
  ranking,
  locked,
  onClose,
  onCreated
}) {
  const dialog = useRef(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const node = dialog.current,
      previous = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return <dialog ref={dialog} className="promotion-dialog" aria-labelledby="promotion-dialog-title" onCancel={e => {
    e.preventDefault();
    if (!busy) onClose();
  }}>
  <div className="promotion-dialog-heading"><div><small>第{source.roundNo}轮 → 第{source.roundNo + 1}轮</small><h2 id="promotion-dialog-title">晋级与再次分组</h2></div><button disabled={busy} onClick={onClose} aria-label="关闭晋级预览">关闭</button></div>
  <PromotionPanel key={source.roundId} roundId={source.roundId} roundNo={source.roundNo} sourceRevision={ranking.revision} ranking={ranking} locked={locked} onCreated={onCreated} onBusyChange={setBusy} />
 </dialog>;
}
