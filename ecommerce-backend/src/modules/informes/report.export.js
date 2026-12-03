import PDFDocument from 'pdfkit';
import writeXlsxFile from 'write-excel-file/node';

const brand = 'UniShop · Informes internos';
const legal = 'Incluye operaciones simuladas si figuran en el periodo. Documento interno sin valor tributario.';
const timestamp = () => new Intl.DateTimeFormat('es-PE',{
    dateStyle:'medium',timeStyle:'short',timeZone:'America/Lima',
}).format(new Date());
const headings = (report) => {
    if (report.context) return [brand,report.titulo,`Generado ${timestamp()} (America/Lima)`,...report.context,legal];
    const f=report.filters;
    return [brand,report.titulo,`Generado ${timestamp()} (America/Lima)`,`Periodo ${f.desde} a ${f.hasta}`,
        `Categoría: ${f.categoria ?? 'Todas'} · Estado: ${f.estado ?? 'Todos'} · Método: ${f.metodo ?? 'Todos'}`,legal];
};
const totals = (report) => report.summary ?? [
    ['Pagos aprobados PEN',report.totals.aprobado],['Aprobado simulado PEN',report.totals.simulado],
    ['Aprobado sin marca de simulación PEN',report.totals.real],['Pedidos creados',report.totals.pedidos],
    ...(report.columnTotal ? [[`Total del informe · ${report.columnTotal.label}${report.columnTotal.money ? ' PEN' : ''}`,report.columnTotal.value]] : []),
];
export function csvCell(value) {
    const text=String(value ?? '');
    const safe=/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(text)&&! /^-\d+(?:\.\d+)?$/.test(text) ? "'"+text : text;
    return '"'+safe.replaceAll('"','""')+'"';
}

async function pdf(report) {
    const doc=new PDFDocument({size:'A4', layout:'landscape',margin:32,bufferPages:true});
    const chunks=[];
    const ready=new Promise((resolve,reject)=>{
        doc.on('data',(chunk)=>chunks.push(chunk));
        doc.on('end',()=>resolve(Buffer.concat(chunks)));
        doc.on('error',reject);
    });
    const width=doc.page.width-64;
    const intro=headings(report);
    doc.font('Helvetica').fillColor('#2563EB').fontSize(14).text(brand);
    doc.fillColor('#0F172A').fontSize(23).text(report.titulo);
    doc.fontSize(9).moveDown(.5);
    for (const line of intro.slice(2)) doc.text(line);
    doc.moveDown(.5);
    for (const [label,value] of totals(report)) doc.text(`${label}: ${value}`);

    if (report.bar && report.rows.length) {
        const sample=report.rows.slice(0,5);
        const max=Math.max(1,...sample.map((row)=>Number(row[report.bar])));
        const label=report.columns[0].key;
        doc.moveDown(.5).text(report.columns.find(({key})=>key===report.bar).label);
        for (const row of sample) {
            const y=doc.y+4;
            doc.fillColor('#0F172A').text(String(row[label]),32,y,{width:210,ellipsis:true,lineBreak:false});
            doc.rect(250,y,Math.max(0,Number(row[report.bar]))/max*310,8).fill('#2563EB');
            doc.fillColor('#0F172A').text(String(row[report.bar]),575,y,{width:150,lineBreak:false});
            doc.y=y+13;
        }
    }
    const column=width/report.columns.length;
    function row(values, header=false) {
        const options={width:column-10};
        const height=Math.max(...values.map((value)=>doc.heightOfString(String(value ?? ''),options)),10)+10;
        if (!header && doc.y+height>doc.page.height-54) {
            doc.addPage();
            row(report.columns.map(({label})=>label),true);
        }
        const y=doc.y;
        doc.rect(32,y,width,height).fill(header ? '#E8F0FF' : '#F8FAFC');
        values.forEach((value,index)=>doc.fillColor('#0F172A').text(String(value ?? ''),37+column*index,y+5,options));
        doc.y=y+height;
    }
    doc.moveDown().fontSize(8);
    row(report.columns.map(({label})=>label),true);
    for (const item of report.rows) row(report.columns.map(({key})=>item[key]));
    if (!report.rows.length) doc.moveDown().text('Sin datos para el periodo consultado.');
    const {count}=doc.bufferedPageRange();
    for (let i=0;i<count;i++) {
        doc.switchToPage(i);
        doc.fontSize(8).fillColor('#475569').text(`UniShop | ${i+1} de ${count}`,32,doc.page.height-42,{width,align:'right',lineBreak:false});
    }
    doc.end();
    return ready;
}

const cell = (value) => ({ type:String,value:String(value ?? '') });
export const exporters = {
    pdf:{ mime:'application/pdf',write:pdf },
    csv:{ mime:'text/csv; charset=utf-8',write:(r)=>Buffer.from('\uFEFF'+[
        ...headings(r).map((value)=>[value]),...totals(r),r.columns.map(({label})=>label),
        ...r.rows.map((row)=>r.columns.map(({key})=>row[key])),
    ].map((row)=>row.map(csvCell).join(',')).join('\r\n')) },
    xlsx:{ mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        write:(r)=>writeXlsxFile([
            {sheet:'Informe',data:[r.columns.map(({label})=>cell(label)),...r.rows.map((row)=>r.columns.map(({key})=>cell(row[key])))]},
            {sheet:'Contexto',data:[...headings(r).map((value)=>[cell(value)]),...totals(r).map((line)=>line.map(cell))]},
        ]).toBuffer() },
};
