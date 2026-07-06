/* ==========================================================================
   SkillOS Chart Templates & Configurations (js/charts.js)
   Green and White Theme configuration.
   ========================================================================== */

/**
 * Draw Radar Chart showing Skill Competency matching
 */
export function drawSkillRadarChart(canvasId, skills, currentLevels, targetLevels, isDark = true) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;

    const gridColor = isDark ? 'rgba(16, 185, 129, 0.1)' : 'rgba(16, 185, 129, 0.08)';
    const textColor = isDark ? '#a7f3d0' : '#0f5132';

    return new Chart(ctx, {
        type: 'radar',
        data: {
            labels: skills,
            datasets: [
                {
                    label: 'Current Skills',
                    data: currentLevels,
                    backgroundColor: 'rgba(16, 185, 129, 0.2)',
                    borderColor: '#10b981',
                    borderWidth: 2,
                    pointBackgroundColor: '#10b981'
                },
                {
                    label: 'Required Skills',
                    data: targetLevels,
                    backgroundColor: 'rgba(52, 211, 153, 0.1)',
                    borderColor: '#34d399',
                    borderWidth: 2,
                    pointBackgroundColor: '#34d399',
                    borderDash: [5, 5]
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: textColor } }
            },
            scales: {
                r: {
                    angleLines: { color: gridColor },
                    grid: { color: gridColor },
                    pointLabels: { color: textColor, font: { size: 11 } },
                    ticks: { display: false, stepSize: 1 },
                    min: 0,
                    max: 5
                }
            }
        }
    });
}

/**
 * Draw Line Chart for Trend tracking
 */
export function drawTrendLineChart(canvasId, labels, dataset, title = 'Trend Data', isDark = true) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;

    const gridColor = isDark ? 'rgba(16, 185, 129, 0.08)' : 'rgba(16, 185, 129, 0.06)';
    const textColor = isDark ? '#a7f3d0' : '#0f5132';

    return new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: title,
                data: dataset,
                borderColor: '#10b981',
                backgroundColor: 'rgba(16, 185, 129, 0.05)',
                borderWidth: 3,
                tension: 0.4,
                fill: true,
                pointBackgroundColor: '#10b981'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: textColor } },
                y: { 
                    grid: { color: gridColor }, 
                    ticks: { 
                        color: textColor,
                        precision: 0,
                        stepSize: 1
                    } 
                }
            }
        }
    });
}

/**
 * Draw Bar Chart for Department comparison
 */
export function drawBarChart(canvasId, labels, data, labelName = 'Capability Score', isDark = true) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;

    const gridColor = isDark ? 'rgba(16, 185, 129, 0.08)' : 'rgba(16, 185, 129, 0.06)';
    const textColor = isDark ? '#a7f3d0' : '#0f5132';

    return new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: labelName,
                data: data,
                backgroundColor: 'rgba(16, 185, 129, 0.75)',
                hoverBackgroundColor: '#10b981',
                borderRadius: 6,
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: textColor } },
                y: { grid: { color: gridColor }, ticks: { color: textColor }, min: 0, max: 100 }
            }
        }
    });
}

/**
 * Draw Doughnut Chart for overview breakdowns
 */
export function drawDoughnutChart(canvasId, labels, data, colors, isDark = true) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;

    const textColor = isDark ? '#a7f3d0' : '#0f5132';

    return new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: colors || ['#10b981', '#059669', '#34d399', '#a7f3d0'],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                }
            },
            cutout: '75%'
        }
    });
}
