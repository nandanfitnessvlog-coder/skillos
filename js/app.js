/* ==========================================================================
   SkillOS Shared Application Utilities (js/app.js)
   Green and White Theme configuration.
   ========================================================================== */

// Theme Management
export function initTheme() {
    document.body.classList.remove('dark-theme');
    document.body.classList.add('light-theme');
    return 'light-theme';
}

export function toggleTheme(toggleBtn) {
    // Deprecated: No-op since dark mode is removed
}

// Toast Notification System
let _toastContainer = null;

function getToastContainer() {
    if (_toastContainer) return _toastContainer;
    _toastContainer = document.createElement('div');
    _toastContainer.id = 'toast-container';
    _toastContainer.style.cssText = `
        position: fixed;
        bottom: 24px;
        right: 24px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        z-index: 9999;
        pointer-events: none;
    `;
    document.body.appendChild(_toastContainer);
    return _toastContainer;
}

export function showToast(message, type = 'success', duration = 3500) {
    const iconMap = {
        success: 'fa-circle-check',
        error:   'fa-circle-xmark',
        warning: 'fa-triangle-exclamation',
        info:    'fa-circle-info',
    };
    const colorMap = {
        success: '#10b981',
        error:   '#064e3b',
        warning: '#34d399',
        info:    '#6ee7b7',
    };

    const container = getToastContainer();
    const toast = document.createElement('div');
    toast.style.cssText = `
        display: flex;
        align-items: center;
        gap: 10px;
        background: var(--bg-card, #0a140f);
        border: 1px solid ${colorMap[type]};
        border-left: 4px solid ${colorMap[type]};
        color: var(--text-primary, #fff);
        padding: 12px 18px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 500;
        backdrop-filter: blur(16px);
        box-shadow: 0 8px 30px rgba(0,0,0,0.3);
        pointer-events: all;
        transform: translateX(120px);
        opacity: 0;
        transition: all 0.35s cubic-bezier(0.4,0,0.2,1);
        max-width: 360px;
        font-family: 'Inter', sans-serif;
    `;
    toast.innerHTML = `
        <i class="fa-solid ${iconMap[type]}" style="color:${colorMap[type]};font-size:16px;flex-shrink:0;"></i>
        <span>${message}</span>
    `;
    container.appendChild(toast);

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            toast.style.transform = 'translateX(0)';
            toast.style.opacity   = '1';
        });
    });

    setTimeout(() => {
        toast.style.transform = 'translateX(120px)';
        toast.style.opacity   = '0';
        setTimeout(() => toast.remove(), 400);
    }, duration);
}

// Master Skill Library
export const SKILL_LIBRARY = {
    'Data & Analytics': [
        'Python', 'SQL', 'R', 'Tableau', 'Power BI', 'Excel Advanced',
        'Machine Learning', 'Deep Learning', 'Data Wrangling', 'Statistics',
        'Pandas', 'NumPy', 'Scikit-learn', 'TensorFlow', 'PyTorch'
    ],
    'Engineering & Dev': [
        'JavaScript', 'TypeScript', 'React', 'Node.js', 'Java', 'C++',
        'Go', 'Rust', 'Kubernetes', 'Docker', 'AWS', 'Azure', 'GCP',
        'CI/CD', 'Terraform', 'REST APIs', 'GraphQL', 'Microservices', 'HTML/CSS'
    ],
    'Product & Design': [
        'Product Strategy', 'User Research', 'Wireframing', 'Figma',
        'Adobe XD', 'UX Writing', 'A/B Testing', 'Agile', 'Scrum',
        'Roadmapping', 'Stakeholder Management', 'OKR Framework'
    ],
    'Marketing & Sales': [
        'SEO/SEM', 'Google Analytics', 'HubSpot', 'Salesforce', 'CRM',
        'Content Strategy', 'Email Marketing', 'Social Media', 'Copywriting',
        'Lead Generation', 'Account Management', 'Negotiation'
    ],
    'Leadership & Soft Skills': [
        'Team Leadership', 'Executive Communication', 'Coaching',
        'Conflict Resolution', 'Change Management', 'Strategic Thinking',
        'Emotional Intelligence', 'Presentation Skills', 'Project Management'
    ],
    'Finance & Ops': [
        'Financial Modeling', 'Excel', 'Budgeting', 'Risk Analysis',
        'Supply Chain', 'Lean Six Sigma', 'Process Optimization',
        'Vendor Management', 'ERP Systems'
    ]
};

// Role Skill Map
export const ROLE_SKILLS_MAP = {
    'Data Analyst': {
        required: ['SQL', 'Python', 'Excel Advanced', 'Tableau', 'Statistics', 'Data Wrangling'],
        preferred: ['Power BI', 'R', 'Machine Learning']
    },
    'Data Scientist': {
        required: ['Python', 'Machine Learning', 'SQL', 'Statistics', 'Pandas', 'Scikit-learn'],
        preferred: ['Deep Learning', 'TensorFlow', 'R', 'Tableau']
    },
    'ML Engineer': {
        required: ['Python', 'Machine Learning', 'TensorFlow', 'Docker', 'Kubernetes', 'Scikit-learn'],
        preferred: ['PyTorch', 'AWS', 'CI/CD', 'Rust']
    },
    'Frontend Developer': {
        required: ['JavaScript', 'TypeScript', 'React', 'HTML/CSS', 'REST APIs', 'Figma'],
        preferred: ['GraphQL', 'Testing', 'Node.js']
    },
    'Backend Developer': {
        required: ['Node.js', 'Java', 'REST APIs', 'SQL', 'Docker', 'AWS'],
        preferred: ['Go', 'Kubernetes', 'Microservices', 'GraphQL']
    },
    'Full Stack Developer': {
        required: ['JavaScript', 'React', 'Node.js', 'SQL', 'REST APIs', 'Docker'],
        preferred: ['TypeScript', 'AWS', 'CI/CD', 'GraphQL']
    },
    'Product Manager': {
        required: ['Product Strategy', 'Agile', 'Roadmapping', 'Stakeholder Management', 'User Research', 'A/B Testing'],
        preferred: ['OKR Framework', 'Scrum', 'SQL', 'Figma']
    },
    'UX Designer': {
        required: ['Figma', 'User Research', 'Wireframing', 'UX Writing', 'Adobe XD', 'A/B Testing'],
        preferred: ['Product Strategy', 'HTML/CSS', 'Agile']
    },
    'DevOps Engineer': {
        required: ['Kubernetes', 'Docker', 'CI/CD', 'Terraform', 'AWS'],
        preferred: ['Azure', 'GCP', 'Python']
    },
    'Marketing Manager': {
        required: ['Content Strategy', 'SEO/SEM', 'Google Analytics', 'Email Marketing', 'Copywriting'],
        preferred: ['HubSpot', 'Social Media', 'A/B Testing', 'CRM']
    },
    'Sales Manager': {
        required: ['Salesforce', 'Account Management', 'Negotiation', 'Lead Generation', 'CRM'],
        preferred: ['HubSpot', 'Presentation Skills', 'Executive Communication']
    },
    'Engineering Manager': {
        required: ['Team Leadership', 'Agile', 'Scrum', 'Executive Communication', 'Project Management', 'Strategic Thinking'],
        preferred: ['Coaching', 'Change Management', 'OKR Framework']
    },
    'CHRO / HR Leader': {
        required: ['Team Leadership', 'Change Management', 'Coaching', 'Emotional Intelligence', 'Strategic Thinking', 'Conflict Resolution'],
        preferred: ['OKR Framework', 'Executive Communication', 'Budgeting']
    },
    'CEO / Founder': {
        required: ['Strategic Thinking', 'Team Leadership', 'Executive Communication', 'Budgeting', 'Change Management'],
        preferred: ['Product Strategy', 'Negotiation', 'OKR Framework']
    }
};

// Static Career Path Transition Roadmap Data
export const CAREER_PATHS = {
    'Data Analyst → Data Scientist': {
        from: 'Data Analyst',
        to:   'Data Scientist',
        steps: [
            { title: 'Core Python & ML Foundations', duration: '2–3 months', skills: ['Python', 'Scikit-learn', 'Pandas'], icon: 'fa-code', cert: 'Google Data Analytics Certificate' },
            { title: 'Machine Learning Algorithms', duration: '2–3 months', skills: ['Machine Learning', 'Statistics', 'Scikit-learn'], icon: 'fa-brain', cert: 'Coursera ML Specialization' },
            { title: 'Deep Learning & Neural Nets', duration: '3–4 months', skills: ['Deep Learning', 'TensorFlow', 'PyTorch'], icon: 'fa-network-wired', cert: 'deeplearning.ai Certificate' },
            { title: 'Deploy & Production ML', duration: '2 months', skills: ['Docker', 'REST APIs', 'AWS'], icon: 'fa-rocket', cert: 'AWS Machine Learning Specialty' }
        ],
        totalTime: '9–12 months',
        salaryIncrease: '+28%'
    },
    'Frontend Developer → Full Stack Developer': {
        from: 'Frontend Developer',
        to:   'Full Stack Developer',
        steps: [
            { title: 'Node.js & Backend Basics',  duration: '2 months', skills: ['Node.js', 'REST APIs'], icon: 'fa-server', cert: 'freeCodeCamp Back End Certificate' },
            { title: 'Databases & SQL',           duration: '1–2 months', skills: ['SQL'], icon: 'fa-database', cert: 'Oracle SQL Foundations' },
            { title: 'Containerisation & Cloud', duration: '2 months', skills: ['Docker', 'AWS'], icon: 'fa-cloud', cert: 'AWS Solutions Architect Associate' },
            { title: 'Advanced Architecture',    duration: '2–3 months', skills: ['Microservices', 'GraphQL', 'TypeScript'], icon: 'fa-layer-group', cert: 'System Design Interview Prep' }
        ],
        totalTime: '7–9 months',
        salaryIncrease: '+22%'
    },
    'Data Analyst → Product Manager': {
        from: 'Data Analyst',
        to:   'Product Manager',
        steps: [
            { title: 'Product Thinking & Strategy', duration: '1–2 months', skills: ['Product Strategy', 'Roadmapping', 'OKR Framework'], icon: 'fa-lightbulb', cert: 'Product School Certificate' },
            { title: 'User Research & UX',          duration: '1 month', skills: ['User Research', 'Wireframing', 'A/B Testing'], icon: 'fa-users', cert: 'IDEO Design Thinking' },
            { title: 'Agile & Scrum Mastery',       duration: '1 month', skills: ['Agile', 'Scrum', 'Stakeholder Management'], icon: 'fa-arrows-rotate', cert: 'CSM Certification' },
            { title: 'Go-to-Market & Metrics',      duration: '1–2 months', skills: ['Presentation Skills', 'Executive Communication'], icon: 'fa-chart-line', cert: 'Google Project Management Cert' }
        ],
        totalTime: '4–6 months',
        salaryIncrease: '+18%'
    },
    'Backend Developer → DevOps Engineer': {
        from: 'Backend Developer',
        to:   'DevOps Engineer',
        steps: [
            { title: 'Containers & Kubernetes',    duration: '2 months', skills: ['Docker', 'Kubernetes'], icon: 'fa-ship', cert: 'CKA Certification' },
            { title: 'Infrastructure as Code',     duration: '2 months', skills: ['Terraform', 'CI/CD'], icon: 'fa-code-branch', cert: 'HashiCorp Terraform Associate' },
            { title: 'Cloud & Observability',      duration: '2 months', skills: ['AWS'], icon: 'fa-cloud', cert: 'AWS DevOps Engineer Professional' }
        ],
        totalTime: '6–8 months',
        salaryIncrease: '+25%'
    }
};

// Utility Helpers - Restricted to green values
export function stringToColor(str) {
    const colors = [
        '#10b981', '#059669', '#34d399', '#047857', '#064e3b',
        '#6ee7b7', '#14b8a6', '#0f766e', '#a7f3d0', '#022c22'
    ];
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
    return colors[Math.abs(hash) % colors.length];
}

export function timeAgo(timestamp) {
    if (!timestamp) return 'Just now';
    let millis = 0;
    if (timestamp.toMillis) {
        millis = timestamp.toMillis();
    } else if (timestamp instanceof Date) {
        millis = timestamp.getTime();
    } else if (typeof timestamp === 'number') {
        millis = timestamp;
    } else {
        return 'Just now';
    }
    const seconds = Math.floor((Date.now() - millis) / 1000);
    if (seconds < 60)   return 'Just now';
    if (seconds < 3600) return `${Math.floor(seconds/60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds/3600)}h ago`;
    return `${Math.floor(seconds/86400)}d ago`;
}

export function computeSkillGap(currentSkills, targetRole) {
    const roleData = ROLE_SKILLS_MAP[targetRole];
    if (!roleData) return null;

    const required = roleData.required;
    const preferred = roleData.preferred || [];
    const current = (currentSkills || []).map(s => s.toLowerCase());

    const missingRequired = required.filter(s => !current.includes(s.toLowerCase()));
    const missingPreferred = preferred.filter(s => !current.includes(s.toLowerCase()));
    const matched = required.filter(s => current.includes(s.toLowerCase()));

    const readiness = required.length > 0 ? Math.round((matched.length / required.length) * 100) : 0;
    const risk = readiness >= 75 ? 'green' : readiness >= 45 ? 'yellow' : 'red';

    return { missingRequired, missingPreferred, matched, readiness, risk, required, preferred };
}

export function debounce(fn, delay) {
    let timer;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), delay);
    };
}

export function getCurrencySymbol(code) {
    const symbols = {
        'USD': '₹',
        'INR': '₹',
        'EUR': '€',
        'GBP': '£'
    };
    return symbols[code] || '₹';
}
