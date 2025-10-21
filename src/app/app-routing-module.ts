import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { AuthGuard } from './core/guards/auth.guard';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { LoginComponent } from './pages/login/login.component';
import { AdminDashboardComponent } from './pages/admin-dashboard/admin-dashboard.component';
import { UsersComponent } from './pages/users/users.component';
import { MutuellesComponent } from './pages/mutuelles/mutuelles.component';
import { CommunesComponent } from './pages/communes/communes.component';
import { EntreprisesComponent } from './pages/entreprises/entreprises.component';
import { PrestatairesComponent } from './pages/prestataires/prestataires.component';
import { MedicamentsComponent } from './pages/medicaments/medicaments.component';
import { AdherentsComponent } from './pages/adherents/adherents.component';
import { AyantsDroitComponent } from './pages/ayants-droit/ayants-droit.component';

const routes: Routes = [
  {
    path: 'login',
    component: LoginComponent
  },
  {
    path: '',
    component: DashboardComponent,
    canActivate: [AuthGuard],
    pathMatch: 'full'
  },
  {
    path: 'admin',
    component: AdminDashboardComponent,
    canActivate: [AuthGuard],
    data: { roles: ['super-admin'] }
  },
  {
    path: 'users',
    component: UsersComponent,
    canActivate: [AuthGuard],
    data: { roles: ['super-admin', 'admin-mutuelle'] }
  },
  {
    path: 'mutuelles',
    component: MutuellesComponent,
    canActivate: [AuthGuard],
    data: { roles: ['super-admin', 'admin-mutuelle'] }
  },
  {
    path: 'communes',
    component: CommunesComponent,
    canActivate: [AuthGuard],
    data: { roles: ['super-admin', 'admin-mutuelle'] }
  },
  {
    path: 'entreprises',
    component: EntreprisesComponent,
    canActivate: [AuthGuard],
    data: { roles: ['super-admin', 'admin-mutuelle'] }
  },
  {
    path: 'prestataires',
    component: PrestatairesComponent,
    canActivate: [AuthGuard],
    data: { roles: ['super-admin', 'admin-mutuelle'] }
  },
  {
    path: 'medicaments',
    component: MedicamentsComponent,
    canActivate: [AuthGuard],
    data: { roles: ['super-admin', 'admin-mutuelle'] }
  },
  {
    path: 'adherents',
    component: AdherentsComponent,
    canActivate: [AuthGuard],
    data: { roles: ['super-admin', 'admin-mutuelle'] }
  },
  {
    path: 'ayants-droit',
    component: AyantsDroitComponent,
    canActivate: [AuthGuard],
    data: { roles: ['super-admin', 'admin-mutuelle'] }
  },
  {
    path: '**',
    redirectTo: ''
  }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule {}
