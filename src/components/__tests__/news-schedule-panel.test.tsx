import { render, screen } from '@testing-library/react';
import NewsSchedulePanel from '@/components/dashboard/NewsSchedulePanel';
import type { NewsStatusValue } from '@/lib/news/status';

function renderPanel(status: NewsStatusValue) {
  return render(
    <NewsSchedulePanel
      article={{
        id: 'news-1',
        slug: 'artikel',
        status,
        scheduledPublishLocal: '2027-01-01T10:00',
        unpublishLocal: '2027-01-08T23:59',
      }}
      action={() => {}}
    />,
  );
}

describe('NewsSchedulePanel', () => {
  it('offers the schedule form for a draft', () => {
    renderPanel('DRAFT');

    expect(screen.getByLabelText('Veröffentlichung planen')).toHaveValue('2027-01-01T10:00');
    expect(screen.getByRole('button', { name: 'Termin speichern' })).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Planung abbrechen' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ende speichern' })).toBeInTheDocument();
  });

  it('offers moving and cancelling the plan for a scheduled article', () => {
    renderPanel('SCHEDULED');

    expect(screen.getByLabelText('Neuer Termin')).toHaveValue('2027-01-01T10:00');
    expect(screen.getByRole('button', { name: 'Termin verschieben' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Planung abbrechen' })).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('explains the archive step for a published article and offers no schedule form', () => {
    renderPanel('PUBLISHED');

    expect(screen.getByRole('note')).toHaveTextContent(/nur\s+für Entwürfe und geplante Artikel/);
    expect(screen.queryByLabelText('Veröffentlichung planen')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Neuer Termin')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Termin speichern' })).not.toBeInTheDocument();
    // Changing the publication end date is still a valid action.
    expect(screen.getByLabelText('Veröffentlichungsende ändern (optional)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ende speichern' })).toBeInTheDocument();
  });

  it('renders nothing for an archived article', () => {
    const { container } = renderPanel('ARCHIVED');

    expect(container).toBeEmptyDOMElement();
  });
});
