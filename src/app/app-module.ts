import { HTTP_INTERCEPTORS, HttpClientModule } from '@angular/common/http';
import { NgModule, provideBrowserGlobalErrorListeners } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { ReactiveFormsModule } from '@angular/forms';

import { AppRoutingModule } from './app-routing-module';
import { App } from './app';
import { AuthInterceptor } from './core/interceptors/auth.interceptor';
import { AdminDashboardComponent } from './pages/admin-dashboard/admin-dashboard.component';
import { DashboardComponent } from './pages/dashboard/dashboard.component';
import { LoginComponent } from './pages/login/login.component';
import { UsersComponent } from './pages/users/users.component';
import { MutuellesComponent } from './pages/mutuelles/mutuelles.component';
import { CommunesComponent } from './pages/communes/communes.component';
import { EntreprisesComponent } from './pages/entreprises/entreprises.component';
import { PrestatairesComponent } from './pages/prestataires/prestataires.component';
import { MedicamentsComponent } from './pages/medicaments/medicaments.component';
import { AdherentsComponent } from './pages/adherents/adherents.component';
import { AyantsDroitComponent } from './pages/ayants-droit/ayants-droit.component';

@NgModule({
  declarations: [
    App,
    AdminDashboardComponent,
    DashboardComponent,
    LoginComponent,
    UsersComponent,
    MutuellesComponent,
    CommunesComponent,
    EntreprisesComponent,
    PrestatairesComponent,
    MedicamentsComponent,
    AdherentsComponent,
    AyantsDroitComponent
  ],
  imports: [
    BrowserModule,
    AppRoutingModule,
    HttpClientModule,
    ReactiveFormsModule
  ],
  providers: [
    provideBrowserGlobalErrorListeners(),
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true
    }
  ],
  bootstrap: [App]
})
export class AppModule { }
