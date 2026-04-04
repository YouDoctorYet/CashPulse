import { useLocation, useNavigate } from "react-router-dom";

function DashboardIcon()
{
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="7" height="7" />
            <rect x="14" y="3" width="7" height="7" />
            <rect x="3" y="14" width="7" height="7" />
            <rect x="14" y="14" width="7" height="7" />
        </svg>
    );
}

function SpendingIcon()
{
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>
    );
}

function CalendarIcon()
{
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
    );
}

function AccountsIcon()
{
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
    );
}

function SettingsIcon()
{
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
    );
}

function LogoutIcon()
{
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
    );
}

function BrandIcon()
{
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="1" x2="12" y2="23" />
            <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>
    );
}

function NavigationSidebar(props)
{
    const current_location = useLocation();
    const navigate_to = useNavigate();

    const nav_items = [];
    nav_items.push({ path: '/dashboard', label: 'Dashboard', icon: DashboardIcon });
    nav_items.push({ path: '/spending', label: 'Spending', icon: SpendingIcon });
    nav_items.push({ path: '/projection', label: 'Projections', icon: CalendarIcon });
    nav_items.push({ path: '/accounts', label: 'Accounts', icon: AccountsIcon });
    nav_items.push({ path: '/settings', label: 'Settings', icon: SettingsIcon });

    function handleNavClick(nav_path)
    {
        navigate_to(nav_path);
    }

    function handleLogoutClick()
    {
        if (props['onLogout'])
        {
            props['onLogout']();
        }
    }

    const nav_elements = [];
    for (const nav_item of nav_items)
    {
        const is_active = current_location['pathname'] == nav_item['path'];
        const item_class = 'sidebar-nav-item' + (is_active ? ' sidebar-nav-item-active' : '');
        const IconComponent = nav_item['icon'];

        nav_elements.push(
            <button
                key={nav_item['path']}
                className={item_class}
                onClick={function() { handleNavClick(nav_item['path']); }}
                title={nav_item['label']}
            >
                <span className="sidebar-nav-icon"><IconComponent /></span>
                <span className="sidebar-nav-label">{nav_item['label']}</span>
            </button>
        );
    }

    return (
        <nav className="sidebar">
            <div className="sidebar-brand">
                <div className="sidebar-brand-icon">
                    <BrandIcon />
                </div>
                <span className="sidebar-brand-text">CashPulse</span>
            </div>
            <div className="sidebar-menu">
                {nav_elements}
            </div>
            <div className="sidebar-bottom">
                <button className="sidebar-nav-item sidebar-logout-btn" onClick={handleLogoutClick} title="Logout">
                    <span className="sidebar-nav-icon"><LogoutIcon /></span>
                    <span className="sidebar-nav-label">Logout</span>
                </button>
            </div>
        </nav>
    );
}

export default NavigationSidebar;
