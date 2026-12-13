// One token system for the report, the desktop panel and the statement draft.
// The two-tone focus ring (ink + signal yellow) is the only loud element.
export const tokens = `
:root{--paper:#f3f5f8;--surface:#fff;--ink:#14243b;--muted:#4b5b70;--rule:#cdd5df;--signal:#ffd43b;
--confirmed:#b42318;--confirmed-fill:#fdecea;--likely:#8a5300;--likely-fill:#fff1d6;--review:#1f57a3;--review-fill:#e8f0fb;
--display:Bahnschrift,"DIN Alternate","Segoe UI",system-ui,sans-serif;
font:100%/1.55 "Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;color:var(--ink);background:var(--paper)}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;overflow-wrap:anywhere}
:focus-visible{outline:3px solid var(--ink);outline-offset:4px;box-shadow:0 0 0 4px var(--signal)}
a{color:var(--ink);text-underline-offset:.22em}
a:hover{text-decoration-thickness:2px}
h1,h2,h3{font-family:var(--display);font-stretch:87.5%;font-weight:600;line-height:1.15;margin:0;text-wrap:balance}
p{margin:0}
pre,code{font:.875rem/1.5 Consolas,"SFMono-Regular",monospace;white-space:pre-wrap;overflow-wrap:anywhere}
`;

export const styles =
  tokens +
  `
header,main,footer{width:min(100% - 2.5rem,62rem);margin:0 auto}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:.75rem 1.5rem;flex-wrap:wrap}
header{padding:1.5rem 0 1.25rem;border-bottom:1px solid var(--rule)}
footer{padding:2rem 0 3rem;color:var(--muted);border-top:1px solid var(--rule);margin-top:3rem}
footer a{color:var(--ink)}
.brand{display:flex;align-items:center;gap:.6rem;font:600 1.5rem/1 var(--display);font-stretch:87.5%}
svg{flex:none}
[tabindex],:target{scroll-margin:1.5rem}
h1{font-size:clamp(2.25rem,5vw,3rem);margin-top:2.25rem}
h2{font-size:1.5rem;display:flex;align-items:center;gap:.55rem;flex-wrap:wrap}
.subline{margin:.5rem 0 1.75rem;color:var(--muted);font-size:1.0625rem}
.subline strong{color:var(--ink)}
.glyph{display:inline-block;vertical-align:-.1em}
.confirmed{--tone:var(--confirmed);--fill:var(--confirmed-fill)}
.likely{--tone:var(--likely);--fill:var(--likely-fill)}
.needs-review{--tone:var(--review);--fill:var(--review-fill)}
.glyph,.number{color:var(--tone)}
/* Certainty scale: fill level shows how sure the scanner is. */
.scale{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:var(--surface);border:1px solid var(--rule);border-radius:.5rem}
.scale a{display:flex;flex-direction:column;gap:.35rem;padding:1rem 1.25rem;text-decoration:none;border-radius:.5rem}
.scale a+a{border-left:1px solid var(--rule);border-radius:0}
.scale a:last-child{border-radius:0 .5rem .5rem 0}
.scale .label{display:flex;align-items:center;gap:.45rem;font-weight:600}
.scale a:hover .label{text-decoration:underline}
.scale b{font:600 2.25rem/1 var(--display);font-variant-numeric:tabular-nums}
.quick,.warning{margin-top:1rem;padding:1.1rem 1.35rem;border-left:4px solid var(--ink);background:var(--surface)}
.warning{border-left-color:var(--likely);background:var(--likely-fill)}
.quick h2,.warning h2{font-size:1.125rem;margin-bottom:.35rem}
.quick p{max-width:52rem}
.quick a{display:inline-block;margin-top:.5rem;font-weight:600}
.warning p+p{margin-top:.3rem}
section{margin-top:2.75rem}
section>h2 .number{font:600 1.125rem/1 var(--display);background:var(--fill);border-radius:1rem;padding:.25rem .6rem;font-variant-numeric:tabular-nums}
.subtitle{margin-top:.4rem;color:var(--muted);max-width:48rem}
.box,.panel{margin-top:.85rem;background:var(--surface);border:1px solid var(--rule);border-radius:.5rem}
.box[open]{border-color:#9aa8b8}
summary{cursor:pointer;padding:1rem 1.25rem;min-height:44px}
.box>summary{font:600 1.125rem/1.3 var(--display);font-stretch:87.5%}
.box>summary::marker{color:var(--tone)}
.box>summary small{display:block;margin-top:.15rem;font:400 .9375rem/1.4 "Segoe UI",system-ui,sans-serif;color:var(--muted)}
.body{padding:0 1.25rem 1rem}
.advice{max-width:50rem;margin-bottom:.75rem}
.locations{list-style:none;padding:0;margin:0}
.locations>li{padding:.9rem 0 .4rem;border-top:1px solid var(--rule)}
.place{display:flex;gap:.15rem 1rem;flex-wrap:wrap;align-items:baseline}
.place small{color:var(--muted);font-size:.9375rem}
.location>p{margin-top:.4rem}
.ratio{display:inline-block;margin-top:.45rem;padding:.3rem .65rem;border-radius:.3rem;background:var(--confirmed-fill);font-size:.9375rem}
.more>summary,.technical>summary{padding:.55rem 0;font-weight:600;width:fit-content}
.technical>div{padding:1rem 1.1rem;border-radius:.375rem;background:var(--paper);font-size:.9375rem}
dl.facts{display:grid;grid-template-columns:max-content 1fr;gap:.3rem 1rem;margin:.6rem 0 0}
dl.facts dt{font-weight:600}
dl.facts dd{margin:0}
.fix{margin-top:.6rem;padding:.75rem 1rem;border-left:4px solid var(--ink);background:var(--paper)}
pre{margin:.6rem 0 0}
.samples{display:flex;flex-wrap:wrap;gap:.75rem;align-items:stretch}
figure{display:flex;flex-direction:column;gap:.35rem;margin:.6rem 0;padding:.65rem;border:1px solid var(--rule);border-radius:.375rem;max-width:100%}
figcaption{font-size:.875rem;font-weight:600}
img{max-width:100%;height:auto}
.samples figure.overview{flex:1 1 18rem;max-width:26rem}
.samples figure.zoom{flex:0 1 auto}
.samples figure.zoom img{width:auto;max-height:16rem;object-fit:contain}
.panel{padding:1.35rem}
.panel>ol{padding-left:1.25rem;margin:.75rem 0 0}
.panel details{border-top:1px solid var(--rule);margin-top:1rem}
.panel summary{padding:.9rem 0}
.panel p,.panel li{max-width:52rem}
.panel li+li{margin-top:.45rem}
table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:.9375rem}
th,td{text-align:left;vertical-align:top;padding:.6rem;border-bottom:1px solid var(--rule)}
th{background:var(--paper)}
caption{text-align:left;margin-bottom:.6rem;color:var(--muted)}
@media(max-width:44rem){
 header,main,footer{width:min(100% - 1.5rem,62rem)}
 .scale{grid-template-columns:1fr}
 .scale a{flex-direction:row;align-items:center;justify-content:space-between;padding:.75rem 1rem}
 .scale a+a{border-left:0;border-top:1px solid var(--rule)}
 .scale a,.scale a:last-child{border-radius:0}
 .scale b{font-size:1.75rem}
 summary,.body,.panel,.quick,.warning{padding-left:1rem;padding-right:1rem}
 .more>summary,.technical>summary{padding-left:0}
 dl.facts{grid-template-columns:1fr}
 dl.facts dd{margin-bottom:.4rem}
 th,td{font-size:.875rem;padding:.35rem}
}
@media print{
 :root{background:#fff;font-size:10pt}
 header a,footer a,.quick a{display:none}
 .box,.panel,.scale{break-inside:avoid-page}
 h2,summary{break-after:avoid}
 details::details-content{content-visibility:visible}
 .locations>li{break-inside:avoid}
}
`;
