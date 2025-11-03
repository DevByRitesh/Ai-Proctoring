# ExamGuard Angular Frontend

This is the Angular version of the ExamGuard proctoring system frontend, converted from React.

## Features

- **Authentication System**: Login and registration with JWT tokens
- **Student Dashboard**: View available exams, take exams, manage profile
- **Admin Dashboard**: Monitor exams, sessions, and violations
- **Face Registration**: Capture face samples for verification
- **Exam Taking Interface**: Proctored exam environment with monitoring
- **Responsive Design**: Built with Tailwind CSS

## Technology Stack

- **Angular 17**: Modern Angular with standalone components
- **TypeScript**: Type-safe development
- **Tailwind CSS**: Utility-first CSS framework
- **Lucide Angular**: Icon library
- **RxJS**: Reactive programming

## Project Structure

```
src/
├── app/
│   ├── components/          # UI Components
│   │   ├── login/
│   │   ├── register/
│   │   ├── student-dashboard/
│   │   ├── admin-dashboard/
│   │   ├── exam-taking/
│   │   └── face-registration/
│   ├── services/            # Business Logic
│   │   ├── auth.service.ts
│   │   └── api.service.ts
│   ├── models/              # TypeScript Interfaces
│   │   ├── user.model.ts
│   │   └── exam.model.ts
│   ├── guards/              # Route Guards
│   │   └── auth.guard.ts
│   ├── interceptors/        # HTTP Interceptors
│   │   └── auth.interceptor.ts
│   └── app.routes.ts        # Routing Configuration
└── environments/            # Environment Configuration
```

## Getting Started

### Prerequisites

- Node.js (v18 or higher)
- npm or yarn
- Angular CLI

### Installation

1. Install dependencies:
```bash
npm install
```

2. Install Angular CLI globally (if not already installed):
```bash
npm install -g @angular/cli
```

3. Start the development server:
```bash
ng serve
```

4. Open your browser and navigate to `http://localhost:4200`

### Environment Configuration

Update `src/environments/environment.ts` with your backend URL:

```typescript
export const environment = {
  production: false,
  backendUrl: 'http://localhost:8000'  // Your backend URL
};
```

## Key Differences from React Version

### Architecture
- **Standalone Components**: Uses Angular 17's standalone components instead of modules
- **Dependency Injection**: Services are injected rather than using React hooks
- **RxJS Observables**: Reactive programming with observables instead of promises
- **Route Guards**: Built-in Angular guards for authentication

### State Management
- **Services with BehaviorSubject**: Centralized state management
- **No Context API**: Uses Angular's dependency injection system
- **Reactive Forms**: Angular's reactive forms instead of React Hook Form

### Styling
- **Same Tailwind Classes**: Maintains the same visual design
- **Angular Class Binding**: Uses `[class]` binding instead of template literals
- **Component Styles**: Scoped styles per component

## Components Overview

### Authentication Components
- **LoginComponent**: User login with form validation
- **RegisterComponent**: User registration with role selection

### Dashboard Components
- **StudentDashboardComponent**: Student exam management and profile
- **AdminDashboardComponent**: Admin monitoring and exam management

### Exam Components
- **ExamTakingComponent**: Proctored exam interface
- **FaceRegistrationComponent**: Face sample capture for verification

### Services
- **AuthService**: Authentication and user management
- **ApiService**: HTTP API communication with backend

## Development Guidelines

### Component Structure
```typescript
@Component({
  selector: 'app-example',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, LucideAngularModule],
  template: `<!-- Template here -->`,
  styleUrls: ['./example.component.css']
})
export class ExampleComponent implements OnInit {
  // Component logic
}
```

### Service Pattern
```typescript
@Injectable({
  providedIn: 'root'
})
export class ExampleService {
  private dataSubject = new BehaviorSubject<any>(null);
  public data$ = this.dataSubject.asObservable();
  
  constructor(private http: HttpClient) {}
}
```

### Route Configuration
```typescript
export const routes: Routes = [
  {
    path: 'protected',
    loadComponent: () => import('./component').then(m => m.Component),
    canActivate: [authGuard],
    data: { allowedRoles: ['admin'] }
  }
];
```

## Building for Production

```bash
ng build --configuration production
```

The build artifacts will be stored in the `dist/` directory.

## Testing

```bash
ng test
```

## Contributing

1. Follow Angular style guide
2. Use TypeScript strict mode
3. Implement proper error handling
4. Write unit tests for components and services
5. Use reactive programming patterns with RxJS

## License

This project is part of the ExamGuard proctoring system.