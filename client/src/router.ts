import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import AuthPanel from './AuthPanel.vue'
import { projectPath, teamPath } from './paths'

const Library = () => import('./Library.vue')
const design = () => import('./DesignView.vue')

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
  routes: [
    { path: '/guest', name: 'guest', component: () => import('./GuestView.vue') },
    {
      path: '/',
      component: App,
      children: [
        {
          path: '',
          name: 'home',
          component: Library,
          beforeEnter({ query: { project, team, section } }) {
            if (typeof project === 'string' && project) return projectPath(project)
            if (team || section) {
              return teamPath(
                typeof team === 'string' ? team : undefined,
                section === 'projects' || section === 'all' ? section : 'recent',
              )
            }
          },
        },
        { path: 'all', name: 'default-all', component: Library },
        { path: 'projects', name: 'default-projects', component: Library },
        { path: 'teams/:teamId', name: 'recent', component: Library },
        { path: 'teams/:teamId/all', name: 'all', component: Library },
        { path: 'teams/:teamId/projects', name: 'projects', component: Library },
        { path: 'projects/:projectId', name: 'project', component: Library },
        { path: 'projects/:projectId/members', name: 'access', component: Library },
        { path: 'admin', name: 'admin', component: () => import('./AdminView.vue') },
        { path: 'teams/:teamId/manage', name: 'manage', component: Library },
        { path: 'settings', name: 'settings', component: Library },
        { path: 'profile', name: 'profile', component: Library },
        { path: 'invite', name: 'invite', component: AuthPanel },
        { path: 'viewer', name: 'viewer', component: () => import('./LocalViewer.vue') },
        { path: 'view/:id([a-f0-9]{16})', name: 'view', component: design },
        { path: 'edit/:id([a-f0-9]{16})', name: 'edit', component: design },
        { path: ':pathMatch(.*)*', name: 'missing', component: Library },
      ],
    },
  ],
})
