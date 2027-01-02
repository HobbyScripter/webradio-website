import { render, screen } from '@testing-library/react';

jest.mock('@/app/[locale]/(admin)/admin/actions', () => ({
  setUserPermissionOverrideAction: jest.fn(),
}));

import UserPermissionOverrides from '@/components/admin/UserPermissionOverrides';
import type { PermissionKey } from '@/lib/permissions';

function renderOverrides(props: Partial<React.ComponentProps<typeof UserPermissionOverrides>> = {}) {
  return render(
    <UserPermissionOverrides
      userId="user-1"
      targetRole="USER"
      overrides={[]}
      effectiveCount={1}
      isTargetSystemAdmin={false}
      isSelf={false}
      canAssign
      canRevoke
      availablePermissions={['news.view', 'users.view'] as PermissionKey[]}
      {...props}
    />,
  );
}

describe('UserPermissionOverrides', () => {
  it('offers only server-approved permissions and effects the actor may grant', () => {
    renderOverrides({ canAssign: true, canRevoke: false });

    const permissionOptions = Array.from(
      screen.getByLabelText('Berechtigung').querySelectorAll('option'),
    )
      .map((option) => option.value)
      .filter(Boolean);
    expect(permissionOptions).toEqual(['news.view', 'users.view']);

    const effectOptions = Array.from(
      screen.getByLabelText('Wirkung').querySelectorAll('option'),
    ).map((option) => option.value);
    expect(effectOptions).toEqual(['GRANT']);
  });

  it('offers only revoke effects when the actor may not grant', () => {
    renderOverrides({ canAssign: false, canRevoke: true });

    const effectOptions = Array.from(
      screen.getByLabelText('Wirkung').querySelectorAll('option'),
    ).map((option) => option.value);
    expect(effectOptions).toEqual(['DENY', 'NONE']);
  });

  it('hides the form for SYSTEM_ADMIN targets and when no permissions are available', () => {
    const { container, rerender } = renderOverrides({
      targetRole: 'SYSTEM_ADMIN',
      isTargetSystemAdmin: true,
      availablePermissions: [],
    });
    expect(container.querySelector('form')).toBeNull();
    expect(screen.getByText(/Overrides sind nicht möglich/)).toBeInTheDocument();

    rerender(
      <UserPermissionOverrides
        userId="user-1"
        targetRole="ADMIN"
        overrides={[]}
        effectiveCount={1}
        isTargetSystemAdmin={false}
        isSelf={false}
        canAssign
        canRevoke
        availablePermissions={[]}
      />,
    );
    expect(container.querySelector('form')).toBeNull();
  });
});
