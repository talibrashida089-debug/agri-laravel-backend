window.PAGE = {
  title: () => 'Activity Logs', sub: () => 'Audit trail of important actions in the system',
  run(view) {
    const { esc, fdt } = UI;
    view.innerHTML = '<div class="card-x" id="tbl"></div>';
    new UI.DataTable({
      el: '#tbl', url: '/api/activity', dates: true, limit: 15, placeholder: 'Search action, details or user…', icon: 'bi-clock-history', emptyText: 'No activity recorded yet.',
      columns: [{ label: 'Time', render: (r) => fdt(r.created_at) }, { label: 'User', render: (r) => esc(r.user || 'System / signed out') }, { label: 'Action', render: (r) => `<b>${esc(r.action)}</b>` }, { label: 'Details', key: 'details' }, { label: 'IP', render: (r) => `<span class="small">${esc(r.ip_address || '')}</span>` }]
    });
  }
};
