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
  it('offers the schedule form only after approval', () => {
    renderPanel('APPROVED');

    expect(screen.getByLabelText('Veröffentlichung planen')).toHaveValue('2027-01-01T10:00');
    expect(screen.getByRole('button', { name: 'Termin speichern' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Jetzt veröffentlichen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Planung abbrechen' })).not.toBeInTheDocument();
  });

  it('does not offer scheduling for drafts or articles in review', () => {
    renderPanel('DRAFT');
    expect(screen.queryByLabelText('Veröffentlichung planen')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Termin speichern' })).not.toBeInTheDocument();
    expect(screen.getByText(/erst nach der Freigabe/)).toBeInTheDocument();
  });

  it('offers moving and cancelling the plan for a scheduled article', () => {
    renderPanel('SCHEDULED');

    expect(screen.getByLabelText('Neuer Termin')).toHaveValue('2027-01-01T10:00');
    expect(screen.getByRole('button', { name: 'Termin verschieben' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Planung abbrechen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Jetzt veröffentlichen' })).toBeInTheDocument();
  });

  it('offers only the end date for a published article and no schedule form', () => {
    renderPanel('PUBLISHED');

    expect(screen.queryByLabelText('Veröffentlichung planen')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Neuer Termin')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Termin speichern' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Veröffentlichungsende ändern (optional)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ende speichern' })).toBeInTheDocument();
  });

  it('hides publication controls without news.publish', () => {
    const { container } = render(
      <NewsSchedulePanel
        article={{
          id: 'news-1',
          slug: 'artikel',
          status: 'APPROVED',
          scheduledPublishLocal: '',
          unpublishLocal: '',
        }}
        action={() => {}}
        canPublish={false}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing for an archived article', () => {
    const { container } = renderPanel('ARCHIVED');

    expect(container).toBeEmptyDOMElement();
  });
});
