// === COLETOR DE MÉTRICAS DESEMPENHO WEB ===
// Deve ser carregado após o carregamento do painel de teleoperação (por exemplo, em base.html)

function logMetric(metric, value) {
    fetch('/log_metric/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            metric: metric,
            value: value,
            timestamp: performance.now()
        })
    }).catch(err => console.warn('Falha ao enviar métrica:', err));
}



window.addEventListener('load', () => {
    const [entry] = performance.getEntriesByType('navigation');
    logMetric('page_load_ms', entry.loadEventEnd.toFixed(2));
    logMetric('ttfb_ms', entry.responseStart.toFixed(2));
    logMetric('dom_interactive_ms', entry.domInteractive.toFixed(2));
});

// Medir tempo entre interação de UI e envio de comando via roslibjs
function measureUILatency() {
    const start = performance.now();
    ros.publish(cmdVelTopic, { linear: 0.2, angular: 0.1 });
    const end = performance.now();
    logMetric('ui_to_publish_latency_ms', (end - start).toFixed(2));
}

// Exemplo: medir a cada clique no joystick
document.getElementById('joystick').addEventListener('input', measureUILatency);