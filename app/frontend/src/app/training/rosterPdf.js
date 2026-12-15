import { jsPDF } from 'jspdf';

const font = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

function linesFor(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const char of String(text || '—')) {
    if (char === '\n') { lines.push(line); line = ''; continue; }
    if (line && ctx.measureText(line + char).width > width) { lines.push(line); line = char; }
    else line += char;
  }
  lines.push(line);
  return lines;
}

// Measure before drawing so long IDs and names stay inside their own card.
function textBox(ctx, text, x, y, width, height, size, weight = 400) {
  let lines;
  for (; size > 1.6; size -= 0.2) {
    ctx.font = `${weight} ${size}px ${font}`;
    lines = linesFor(ctx, text, width);
    if (lines.length * size * 1.3 <= height) break;
  }
  ctx.font = `${weight} ${size}px ${font}`;
  lines = linesFor(ctx, text, width);
  const lineHeight = size * 1.3;
  const maxLines = Math.max(1, Math.floor(height / lineHeight));
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    let last = lines[maxLines - 1];
    while (last && ctx.measureText(last + '…').width > width) last = last.slice(0, -1);
    lines[maxLines - 1] = last + '…';
  }
  lines.forEach((line, i) => ctx.fillText(line, x, y + (height - lines.length * lineHeight) / 2 + i * lineHeight + size));
}

export async function createRosterPdf({ trainingName, roundNo, assignments, signal }) {
  if (!assignments.length) throw Error('本轮暂无已分组学生');
  await document.fonts.ready;
  signal?.throwIfAborted();
  const rows = [...assignments].sort((a, b) => a.groupNo - b.groupNo || a.lane - b.lane);
  const pages = Math.ceil(rows.length / 16);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: `${trainingName} 第${roundNo}轮分组名单`, subject: `共${rows.length}人，每页16张名单卡` });
  for (let page = 0; page < pages; page++) {
    signal?.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvas.width = 2100; canvas.height = 2970;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('浏览器暂不支持 PDF 绘制，请更换浏览器重试');
    ctx.scale(10, 10);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 210, 297);
    ctx.fillStyle = '#111';
    textBox(ctx, '训练分组名单卡', 12, 10, 186, 11, 6.5, 600);
    textBox(ctx, `${trainingName} / 第${roundNo}轮 / 共${rows.length}人`, 12, 23, 186, 9, 3.2);
    ctx.strokeStyle = '#222'; ctx.lineWidth = 0.25;
    ctx.beginPath(); ctx.moveTo(12, 34); ctx.lineTo(198, 34); ctx.stroke();
    rows.slice(page * 16, page * 16 + 16).forEach((entry, index) => {
      const x = 12 + index % 4 * 47.5, y = 40 + Math.floor(index / 4) * 59;
      const w = 43.5, h = 55;
      ctx.strokeStyle = '#777'; ctx.lineWidth = 0.2; ctx.setLineDash([0.8, 0.7]);
      ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
      ctx.fillStyle = '#111';
      textBox(ctx, `第${roundNo}轮`, x + 3, y + 2, 18, 6, 2.8);
      textBox(ctx, `第${entry.groupNo}组`, x + 24, y + 2, 16.5, 6, 2.8, 600);
      ctx.strokeStyle = '#ddd'; ctx.beginPath(); ctx.moveTo(x + 3, y + 10); ctx.lineTo(x + w - 3, y + 10); ctx.stroke();
      textBox(ctx, entry.student.name, x + 3, y + 13, 24, 22, 5.3, 600);
      textBox(ctx, String(entry.lane).padStart(2, '0'), x + 29, y + 15, 11.5, 12, 7.2, 600);
      textBox(ctx, '号靶位', x + 29, y + 27, 11.5, 5, 2.4);
      textBox(ctx, '学号 ' + (entry.student.externalId || entry.student.externalIdMasked || '—'), x + 3, y + 37, w - 6, 10, 3);
      ctx.fillStyle = '#777'; textBox(ctx, trainingName, x + 3, y + 48, w - 6, 4, 2.3);
    });
    ctx.strokeStyle = '#ccc'; ctx.beginPath(); ctx.moveTo(12, 280); ctx.lineTo(198, 280); ctx.stroke();
    ctx.fillStyle = '#666';
    textBox(ctx, '每页16人 · 虚线可作裁切参考', 12, 281, 135, 6, 2.3);
    textBox(ctx, `第 ${page + 1} / ${pages} 页`, 175, 281, 23, 6, 2.3);
    if (page) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 210, 297);
    canvas.width = 0; canvas.height = 0;
    // Yield between pages so switching the viewed round can cancel the eventual download.
    await new Promise(resolve => setTimeout(resolve, 0));
    signal?.throwIfAborted();
  }
  return pdf;
}

export function rosterFilename(trainingName, roundNo) {
  return `${String(trainingName).replace(/[\\/:*?"<>|]|\p{Cc}/gu, '_').slice(0, 60)}-第${roundNo}轮-分组名单.pdf`;
}
