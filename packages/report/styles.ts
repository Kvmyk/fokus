export const styles = `
*{box-sizing:border-box}
:root{font:100%/1.55 "Segoe UI",system-ui,sans-serif;color:#102f36;background:#f4f7f6;--ink:#102f36;--muted:#455f66;--green:#006650;--line:#d5e0de;--lite:#e5f5ee}
body{margin:0;overflow-wrap:anywhere}
header,main,footer{width:min(100% - 2rem,65rem);margin:auto}
header,footer,.brand,.subline,.row,summary,.metrics a,.metric-head,.samples,figure{display:flex;align-items:center;gap:.65rem}
header,footer,.row{justify-content:space-between;flex-wrap:wrap}
header{padding:1.55rem 0;border-bottom:1px solid var(--line)}
footer{padding:1.75rem 0 3rem}
a,summary{color:var(--green);font-weight:600;text-underline-offset:.2em}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid #2649c6;outline-offset:3px;border-radius:.35rem}
[tabindex],:target{scroll-margin:1.5rem}
.brand{font-size:1.55rem;letter-spacing:-.05em;font-weight:750}
h1,h2,h3,p{margin:0}
h1,h2,h3{letter-spacing:-.035em;line-height:1.18}
h1{font-size:clamp(2rem,4vw,2.7rem);margin-top:2rem}
h2{font-size:1.52rem}
h3{font-size:1.15rem}
svg{flex:none}
.subline{margin:.65rem 0 1.65rem;flex-wrap:wrap;gap:.3rem 1.25rem}
.subline,.subtitle,small,footer,caption{color:var(--muted)}
.subline strong{color:var(--green)}
.subtitle{margin-top:.45rem;max-width:49rem}
.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}
.metrics a,.box,.panel{background:#fff;border:1px solid var(--line);border-radius:1rem;box-shadow:0 3px 8px #18352e06}
.metrics a{position:relative;align-items:flex-start;flex-direction:column;justify-content:center;text-decoration:none;padding:1.1rem 1.25rem;color:var(--ink);gap:.45rem}
.metrics a:hover,.box:has(>summary:hover){border-color:var(--green)}
.metrics a:hover .metric-head{text-decoration:underline}
.metrics b{font-size:2.35rem;line-height:1.1;letter-spacing:-.035em}
.metrics .arrow{position:absolute;bottom:1.3rem;right:1.25rem;color:var(--green)}
.confirmed{--tone:#993420;--fill:#ffebe5}
.likely{--tone:#845100;--fill:#fff1ce}
.needs-review{--tone:#285493;--fill:#e9f1ff}
.tag,.number{border-radius:2rem;background:var(--fill);color:var(--tone);font-weight:700;line-height:1.55;display:inline-flex;align-items:center;justify-content:center;min-width:1.8rem;padding:.1rem .5rem}
.tag{width:1.8rem;height:1.8rem;font-size:1.05rem}
.quick,.warning{padding:1.25rem 1.5rem;border-radius:1rem;background:#dcf2e7;border:1px solid #b5dacb;margin-top:1rem}
.quick h2,.warning h2{font-size:1.1rem;letter-spacing:-.015em;margin-bottom:.4rem}
.quick h2{color:#075645}
.quick p{max-width:54rem}
.quick a{display:inline-block;margin-top:.65rem}
.warning{background:#fff2da;border-color:#e0c596}
section{margin-top:2.1rem}
section h2 .number{font-size:1rem;vertical-align:middle;letter-spacing:0;margin-left:.4rem}
.box,.panel{margin-top:.85rem}
summary{cursor:pointer;list-style:none;padding:1.15rem 1.35rem;min-height:44px}
summary::-webkit-details-marker{display:none}
summary:after{content:"";border:solid currentColor;border-width:0 2px 2px 0;width:.5rem;height:.5rem;transform:rotate(45deg);margin:0 .25rem .22rem auto;flex:none}
details[open]>summary:after{transform:rotate(225deg);margin-bottom:-.15rem}
.box>summary{color:var(--ink);font-weight:650;font-size:1.12rem;letter-spacing:-.015em}
.box>summary:after{margin-left:.5rem}
.box>summary span:first-child{flex:1}
small{font-size:.92rem;font-weight:500;letter-spacing:0}
.body{padding:0 1.35rem 1rem}
.advice{color:#245349;max-width:52rem;margin-bottom:1rem}
.locations{list-style:none;padding:0;margin:0}
.locations>li{padding:1rem 0 .45rem;border-top:1px solid var(--line)}
.place{display:flex;gap:.2rem 1rem;flex-wrap:wrap;align-items:baseline}
.place strong{font-size:1.02rem}
.ratio{display:inline-block;background:#f1f5f5;border-radius:.4rem;padding:.35rem .7rem;font-size:.92rem;margin-top:.4rem}
.more>summary,.technical>summary{display:inline-flex;padding:.5rem 0;color:var(--green);font-size:.96rem}
.more>summary:after,.technical>summary:after{margin-left:.15rem}
.more>summary:hover,.technical>summary:hover{text-decoration:underline}
.technical>div{background:#f4f7f6;border-radius:.75rem;padding:1rem;font-size:.95rem}
.technical p+p,.body p+p{margin-top:.45rem}
pre,code{font: .94rem/1.5 Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
pre{margin:.5rem 0 0}
.samples{flex-wrap:wrap;align-items:stretch}
figure{margin:.6rem 0;flex-direction:column;background:#f2f6f5;padding:.75rem;border-radius:.6rem;max-width:100%}
figcaption{font-size:.9rem;font-weight:600}
img{max-width:100%;height:auto}
.panel{padding:1.35rem}
.panel details{border-top:1px solid var(--line);margin-top:1rem}
.panel summary{padding:1rem 0}
.panel p,.panel li{max-width:54rem}
.panel li+li{margin-top:.45rem}
table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:.94rem}
th,td{text-align:left;vertical-align:top;padding:.65rem;border-bottom:1px solid var(--line)}
th{background:#eef5f2}
caption{text-align:left;margin-bottom:.6rem}
@media(max-width:46rem){
 .metrics{grid-template-columns:1fr;gap:.55rem}
 .metrics a{flex-direction:row;align-items:center;padding:.85rem 1rem}
 .metrics b{margin-left:auto;font-size:1.45rem}
 .metrics .arrow{position:static}
 .body,.box>summary,.panel,.quick,.warning{padding:1rem}
 .body{padding-top:0}
 .box>summary{font-size:1.05rem;display:grid;grid-template-columns:1fr auto;gap:.3rem}
 .box>summary:after{grid-column:2;grid-row:1/3}
 .subline{font-size:.94rem}
 header{padding:1rem 0}
 h1{margin-top:1.35rem}
 th,td{font-size:.86rem;padding:.3rem}
}
@media print{
 :root{background:white;font-size:10pt}
 header a,footer a,.quick a,summary:after,.arrow{display:none}
 .metrics{grid-template-columns:repeat(3,1fr)}
 .box,.panel,.metrics a{box-shadow:none}
 h2,summary{break-after:avoid}
 details::details-content{content-visibility:visible}
 .locations>li{break-inside:avoid}
}
`;
